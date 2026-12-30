import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import EJSON from 'ejson';
import chunk from 'lodash/chunk';
import type { Collection } from '@nozbe/watermelondb';
import type Model from '@nozbe/watermelondb/Model';

import database from '~/lib/database';
import protectedFunction from '../helpers/protectedFunction';
import log from '../helpers/log';
import { store } from '~/lib/store/auxStore';
import { handlePayloadUserInteraction } from '~/lib/apps/actions';
import buildMessage from '../helpers/buildMessage';
import EventEmitter from '../helpers/events';
import { removedRoom } from '~/actions/room';
import { setPreference, setUser } from '~/actions/login';
import { INAPP_NOTIFICATION_EMITTER } from '~/lib/constants/notifications';
import { Encryption } from '~/lib/encryption';
import updateMessages from '../updateMessages';
import { type IMessage, type TMessageModel } from '~/definitions/IMessage';
import { type IServerRoom, type IRoom, type TRoomModel } from '~/definitions/IRoom';
import { type ISidebarCategory } from '~/definitions/IUser';
import { type ISubscription, type TSubscriptionModel, SubscriptionType } from '~/definitions/ISubscription';
import { type TLoggedUserModel } from '~/definitions/ILoggedUser';
import { type TThreadMessageModel } from '~/definitions/IThreadMessage';
import { type TThreadModel } from '~/definitions/IThread';
import sdk from '~/lib/services/sdk';
import { type IDDPMessage } from '~/definitions/IDDPMessage';
import { type TAppDatabase } from '~/lib/database/interfaces';
import { E2E_MESSAGE_TYPE } from '~/lib/constants/keys';
import { getRoom } from '../getRoom';
import { merge } from '../helpers/mergeSubscriptionsRooms';
import { getRoomAvatar } from '../helpers/getRoomAvatar';
import { getRoomTitle } from '../helpers/getRoomTitle';
import { getSenderName } from '../helpers/getSenderName';
import { random } from '../helpers/random';
import { handleVideoConfIncomingWebsocketMessages } from '~/actions/videoConf';

const removeListener = (listener: { stop: () => void }) => listener.stop();

let streamListener: Promise<any> | false;
let subscribedHost: string | null = null;
let queue: { [key: string]: ISubscription | IRoom } = {};
let subTimer: ReturnType<typeof setTimeout> | null | false = null;
const WINDOW_TIME = 500;
const ROOMS_PER_WRITE = 3;

export let roomsSubscription: { stop: () => void } | null = null;

interface IRoomUpdate {
	subscription?: ISubscription;
	room?: IServerRoom | IRoom;
}

interface IRoomWrite {
	recordKeys: string[];
	rid?: string;
	prepare: () => Model[];
}

const findOrNull = async <TRecord extends Model>(collection: Collection<TRecord>, id: string): Promise<TRecord | null> => {
	try {
		return await collection.find(id);
	} catch {
		return null;
	}
};

const toPlainSubscription = (record: TSubscriptionModel) =>
	({
		_id: record._id,
		f: record.f,
		t: record.t,
		ts: record.ts,
		ls: record.ls,
		name: record.name,
		fname: record.fname,
		rid: record.rid,
		open: record.open,
		alert: record.alert,
		unread: record.unread,
		userMentions: record.userMentions,
		roomUpdatedAt: record.roomUpdatedAt,
		ro: record.ro,
		lastOpen: record.lastOpen,
		description: record.description,
		announcement: record.announcement,
		bannerClosed: record.bannerClosed,
		topic: record.topic,
		blocked: record.blocked,
		blocker: record.blocker,
		reactWhenReadOnly: record.reactWhenReadOnly,
		archived: record.archived,
		joinCodeRequired: record.joinCodeRequired,
		muted: record.muted,
		unmuted: record.unmuted,
		ignored: record.ignored,
		broadcast: record.broadcast,
		prid: record.prid,
		draftMessage: record.draftMessage,
		lastThreadSync: record.lastThreadSync,
		jitsiTimeout: record.jitsiTimeout,
		autoTranslate: record.autoTranslate,
		autoTranslateLanguage: record.autoTranslateLanguage,
		lastMessage: record.lastMessage,
		roles: record.roles,
		usernames: record.usernames,
		uids: record.uids,
		visitor: record.visitor,
		departmentId: record.departmentId,
		servedBy: record.servedBy,
		livechatData: record.livechatData,
		tags: record.tags,
		encrypted: record.encrypted,
		e2eKeyId: record.e2eKeyId,
		E2EKey: record.E2EKey,
		E2ESuggestedKey: record.E2ESuggestedKey,
		avatarETag: record.avatarETag,
		onHold: record.onHold,
		hideMentionStatus: record.hideMentionStatus,
		category: record.category
	}) as ISubscription;

const toPlainRoom = (record: TRoomModel) =>
	({
		v: record.v,
		ro: record.ro,
		tags: record.tags,
		servedBy: record.servedBy,
		encrypted: record.encrypted,
		e2eKeyId: record.e2eKeyId,
		broadcast: record.broadcast,
		customFields: record.customFields,
		departmentId: record.departmentId,
		livechatData: record.livechatData,
		avatarETag: record.avatarETag
	}) as IRoom;

const prepareOrLog = (prepare: () => Model): Model[] => {
	try {
		return [prepare()];
	} catch (e) {
		log(e);
		return [];
	}
};

const prepareSubscription = (
	collection: Collection<TSubscriptionModel>,
	record: TSubscriptionModel | null,
	{ subscription, merged }: { subscription: ISubscription; merged: ISubscription }
) => {
	if (!record) {
		return collection.prepareCreate(s => {
			s._raw = sanitizedRaw({ id: merged.rid }, collection.schema);
			Object.assign(s, merged);
			if (s.roomUpdatedAt) {
				s.roomUpdatedAt = new Date();
			}
		});
	}
	return record.prepareUpdate(s => {
		Object.assign(s, merged);
		if (subscription.announcement && subscription.announcement !== record.announcement) {
			s.bannerClosed = false;
		}
		if (
			record.hideUnreadStatus &&
			subscription.hasOwnProperty('hideUnreadStatus') &&
			record.hideUnreadStatus !== subscription.hideUnreadStatus
		) {
			s.hideUnreadStatus = !!subscription.hideUnreadStatus;
		}
	});
};

const prepareLastMessage = (
	collection: Collection<TMessageModel>,
	record: TMessageModel | null,
	lastMessage: NonNullable<ReturnType<typeof buildMessage>>
) => {
	if (record) {
		return record.prepareUpdate(() => {
			Object.assign(record, lastMessage);
		});
	}
	return collection.prepareCreate(m => {
		m._raw = sanitizedRaw({ id: lastMessage._id }, collection.schema);
		if (m.subscription) {
			m.subscription.id = lastMessage.rid;
		}
		return Object.assign(m, lastMessage);
	});
};

const readUnsubscribedRoom = async (db: TAppDatabase, room: IServerRoom | IRoom): Promise<IRoomWrite | null> => {
	const roomsCollection = db.get('rooms');
	if (await findOrNull(roomsCollection, room._id)) {
		return null;
	}
	return {
		recordKeys: [`rooms-${room._id}`],
		prepare: () =>
			prepareOrLog(() =>
				roomsCollection.prepareCreate(
					protectedFunction((r: TRoomModel) => {
						r._raw = sanitizedRaw({ id: room._id }, roomsCollection.schema);
						Object.assign(r, room);
					})
				)
			)
	};
};

const readRoomWrite = async (db: TAppDatabase, update: IRoomUpdate): Promise<IRoomWrite | null> => {
	const subCollection = db.get('subscriptions');
	const messagesCollection = db.get('messages');
	let { subscription, room } = update;

	if (!subscription) {
		if (!room) {
			return null;
		}
		const storedSubscription = await findOrNull(subCollection, room._id);
		if (!storedSubscription) {
			return readUnsubscribedRoom(db, room);
		}
		subscription = toPlainSubscription(storedSubscription);
	}

	if (!room) {
		const storedRoom = await findOrNull(db.get('rooms'), subscription.rid);
		room = storedRoom ? toPlainRoom(storedRoom) : undefined;
	}

	const plainSubscription = subscription;
	const merged = merge(plainSubscription, room);
	const { subscribedRoom } = store.getState().room;
	const lastMessage = merged.lastMessage && subscribedRoom !== merged.rid ? buildMessage(merged.lastMessage) : null;
	const subscriptionRecord = await findOrNull(subCollection, merged.rid);
	const messageRecord = lastMessage ? await findOrNull(messagesCollection, lastMessage._id) : null;

	return {
		recordKeys: [`subscriptions-${merged.rid}`, ...(lastMessage ? [`messages-${lastMessage._id}`] : [])],
		rid: merged.rid,
		prepare: () => [
			...prepareOrLog(() => prepareSubscription(subCollection, subscriptionRecord, { subscription: plainSubscription, merged })),
			...(lastMessage ? prepareOrLog(() => prepareLastMessage(messagesCollection, messageRecord, lastMessage)) : [])
		]
	};
};

const readRoomWriteOrLog = async (db: TAppDatabase, update: IRoomUpdate) => {
	try {
		return await readRoomWrite(db, update);
	} catch (e) {
		log(e);
		return null;
	}
};

const splitByRecord = async (db: TAppDatabase, updates: IRoomUpdate[]) => {
	const claimedRecords = new Set<string>();
	const writes: IRoomWrite[] = [];
	const postponed: IRoomUpdate[] = [];
	for (const update of updates) {
		const write = await readRoomWriteOrLog(db, update);
		if (!write) {
			continue;
		}
		if (write.recordKeys.some(key => claimedRecords.has(key))) {
			postponed.push(update);
		} else {
			writes.push(write);
		}
		write.recordKeys.forEach(key => claimedRecords.add(key));
	}
	return { writes, postponed };
};

const batchRoomUpdates = async (db: TAppDatabase, updates: IRoomUpdate[]): Promise<string[]> => {
	const updatedRids: string[] = [];
	let remaining = updates;
	while (remaining.length) {
		const { writes, postponed } = await splitByRecord(db, remaining);
		const records = writes.flatMap(write => write.prepare());
		if (records.length) {
			await db.batch(records);
		}
		updatedRids.push(...writes.flatMap(({ rid }) => (rid ? [rid] : [])));
		remaining = postponed;
	}
	return updatedRids;
};

const batchRoomUpdatesOrSplit = async (db: TAppDatabase, updates: IRoomUpdate[]): Promise<string[]> => {
	try {
		return await batchRoomUpdates(db, updates);
	} catch (e) {
		if (updates.length === 1) {
			log(e);
			return [];
		}
		const updatedRids: string[] = [];
		for (const update of updates) {
			updatedRids.push(...(await batchRoomUpdatesOrSplit(db, [update])));
		}
		return updatedRids;
	}
};

const saveRoomUpdates = async (db: TAppDatabase, updates: IRoomUpdate[], isStopped: () => boolean): Promise<boolean> => {
	try {
		const updatedRids = new Set(await db.write(() => (isStopped() ? Promise.resolve([]) : batchRoomUpdatesOrSplit(db, updates))));
		updatedRids.forEach(rid => {
			Encryption.decryptPendingMessages(rid);
			Encryption.getRoomInstance(rid);
		});
		return updatedRids.size > 0;
	} catch (e) {
		log(e);
		return false;
	}
};

const updateRooms = async (updates: IRoomUpdate[], isStopped = () => false): Promise<void> => {
	const db = database.active;
	const chunks = chunk(updates, ROOMS_PER_WRITE);
	const saved = await Promise.all(chunks.map(roomUpdates => saveRoomUpdates(db, roomUpdates, isStopped)));
	if (saved.some(Boolean)) {
		Encryption.decryptPendingSubscriptions();
	}
};

export const createOrUpdateSubscription = (subscription?: ISubscription, room?: IServerRoom | IRoom): Promise<void> =>
	updateRooms([{ subscription, room }]);

const getSubQueueId = (rid: string) => `SUB-${rid}`;

const getRoomQueueId = (rid: string) => `ROOM-${rid}`;

const debouncedUpdate = (subscription: ISubscription) => {
	if (!subTimer) {
		subTimer = setTimeout(() => {
			const batch = queue;
			queue = {};
			subTimer = null;
			const stream = roomsSubscription;
			const updates: IRoomUpdate[] = [];
			Object.keys(batch).forEach(key => {
				if (batch[key]) {
					if (/SUB/.test(key)) {
						const sub = batch[key] as ISubscription;
						if (!sub.tunread) sub.tunread = [];
						const roomQueueId = getRoomQueueId(sub.rid);
						const room = batch[roomQueueId] as IRoom;
						delete batch[roomQueueId];
						updates.push({ subscription: sub, room });
					} else {
						const room = batch[key] as IRoom;
						const isQueuedOmnichannel = room.t === SubscriptionType.OMNICHANNEL && room.onHold && room.waitingResponse;
						if (isQueuedOmnichannel) {
							return;
						}
						const subQueueId = getSubQueueId(room._id);
						const sub = batch[subQueueId] as ISubscription;
						delete batch[subQueueId];
						updates.push({ subscription: sub, room });
					}
				}
			});
			updateRooms(updates, () => roomsSubscription !== stream);
		}, WINDOW_TIME);
	}
	queue[subscription.rid ? getSubQueueId(subscription.rid) : getRoomQueueId(subscription._id)] = subscription;
};

const setSidebarCategories = async (sidebarCategories: ISidebarCategory[]) => {
	store.dispatch(setUser({ sidebarCategories }));
	const userId = store.getState().login.user.id;
	if (!userId) {
		return;
	}
	try {
		const serversDB = database.servers;
		const userRecord = await serversDB.get('users').find(userId);
		await serversDB.write(() =>
			userRecord.update((record: TLoggedUserModel) => {
				record.sidebarCategories = sidebarCategories;
			})
		);
	} catch (e) {
		log(e);
	}
};

const handleUserData = ({ diff, unset }: { diff: any; unset: any }) => {
	if (diff?.emails?.length > 0) {
		store.dispatch(setUser({ emails: diff.emails }));
	}
	if (diff?.statusLivechat) {
		store.dispatch(setUser({ statusLivechat: diff.statusLivechat }));
	}
	if (diff?.['settings.preferences.showMessageInMainThread'] !== undefined) {
		store.dispatch(setUser({ showMessageInMainThread: diff['settings.preferences.showMessageInMainThread'] }));
	}
	if (diff?.['settings.preferences.alsoSendThreadToChannel'] !== undefined) {
		store.dispatch(setUser({ alsoSendThreadToChannel: diff['settings.preferences.alsoSendThreadToChannel'] }));
	}
	if (diff?.['settings.preferences.sidebarCategories'] !== undefined) {
		setSidebarCategories(diff['settings.preferences.sidebarCategories']);
	}
	if (unset?.['settings.preferences.sidebarCategories']) {
		setSidebarCategories([]);
	}
	if (diff?.['settings.preferences.sidebarSectionsOrder'] !== undefined) {
		store.dispatch(setPreference({ sidebarSectionsOrder: diff['settings.preferences.sidebarSectionsOrder'] }));
	}
	if (unset?.['settings.preferences.sidebarSectionsOrder']) {
		store.dispatch(setPreference({ sidebarSectionsOrder: undefined }));
	}
	if (diff?.avatarETag) {
		store.dispatch(setUser({ avatarETag: diff.avatarETag }));
	}
	if (unset?.avatarETag) {
		store.dispatch(setUser({ avatarETag: '' }));
	}
	if (diff?.bio) {
		store.dispatch(setUser({ bio: diff.bio }));
	}
	if (diff?.nickname) {
		store.dispatch(setUser({ nickname: diff.nickname }));
	}
};

export default function subscribeRooms() {
	const handleStreamMessageReceived = protectedFunction(async (ddpMessage: IDDPMessage) => {
		const db = database.active;

		if (!subscribedHost || sdk.host !== subscribedHost) {
			return;
		}
		if (ddpMessage.msg === 'added') {
			return;
		}
		const [type, data] = ddpMessage.fields.args;
		const [, ev] = ddpMessage.fields.eventName.split('/');
		if (/userData/.test(ev)) {
			const [{ diff, unset }] = ddpMessage.fields.args;
			handleUserData({ diff, unset });
		}
		if (/subscriptions/.test(ev)) {
			if (type === 'removed') {
				try {
					const isOwnRemoval = !!store.getState().room.removalsInFlight[data.rid];
					const subCollection = db.get('subscriptions');
					const sub = await subCollection.find(data.rid);
					// TODO - today the Relation type from watermelon just support one to one relations
					// @ts-ignore
					const messages = (await sub.messages.fetch()) as TMessageModel[];
					// @ts-ignore
					const threads = (await sub.threads.fetch()) as TThreadModel[];
					// @ts-ignore
					const threadMessages = (await sub.threadMessages.fetch()) as TThreadMessageModel[];

					const messagesToDelete = messages?.map((m: TMessageModel) => m.prepareDestroyPermanently());
					const threadsToDelete = threads?.map((m: TThreadModel) => m.prepareDestroyPermanently());
					const threadMessagesToDelete = threadMessages?.map((m: TThreadMessageModel) => m.prepareDestroyPermanently());

					await db.write(async () => {
						await db.batch(sub.prepareDestroyPermanently(), ...messagesToDelete, ...threadsToDelete, ...threadMessagesToDelete);
					});

					Encryption.stopRoom(data.rid);

					if (isOwnRemoval) {
						store.dispatch(removedRoom(data.rid));
					} else {
						EventEmitter.emit('ROOM_REMOVED', { rid: data.rid });
					}
				} catch (e) {
					log(e);
				}
			} else {
				debouncedUpdate(data);
			}
		}
		if (/rooms/.test(ev)) {
			if (type === 'updated' || type === 'inserted') {
				debouncedUpdate(data);
			}
		}
		if (/message/.test(ev)) {
			try {
				const [args] = ddpMessage.fields.args;
				const _id = random(17);
				const message = {
					// @ts-ignore
					u: {
						_id,
						username: 'rocket.cat',
						name: 'Rocket Cat'
					},
					...buildMessage(EJSON.fromJSONValue(args))
				} as IMessage;
				await updateMessages({ rid: args.rid, update: [message] });
			} catch (e) {
				log(e);
			}
		}
		if (/notification/.test(ev)) {
			const [notification] = ddpMessage.fields.args;
			try {
				const {
					payload: { rid, message, sender }
				} = notification;
				const room = await getRoom(rid);
				notification.title = getRoomTitle(room);
				notification.avatar = getRoomAvatar(room);

				// If it's from a encrypted room
				if (message?.t === E2E_MESSAGE_TYPE && (message.msg || message.content)) {
					// Decrypt this message content
					const { msg } = await Encryption.decryptMessage({ ...message, rid });
					// If it's a direct the content is the message decrypted
					if (room.t === 'd') {
						notification.text = msg;
						// If it's a private group we should add the sender name
					} else {
						notification.text = `${getSenderName(sender)}: ${msg}`;
					}
				}
			} catch (e) {
				log(e);
			}
			EventEmitter.emit(INAPP_NOTIFICATION_EMITTER, notification);
		}
		if (/uiInteraction/.test(ev)) {
			const { type: eventType, ...args } = type;
			handlePayloadUserInteraction(eventType, args);
		}
		if (/e2ekeyRequest/.test(ev)) {
			const [roomId, keyId] = ddpMessage.fields.args;
			try {
				await Encryption.provideRoomKeyToUser(keyId, roomId);
			} catch (e) {
				log(e);
			}
		}
		if (/video-conference/.test(ev)) {
			const [action, params] = ddpMessage.fields.args;
			store.dispatch(handleVideoConfIncomingWebsocketMessages({ action, params }));
		}
	});

	const stop = () => {
		if (streamListener) {
			streamListener.then(removeListener);
			streamListener = false;
		}
		queue = {};
		if (subTimer) {
			clearTimeout(subTimer);
			subTimer = false;
		}
		roomsSubscription = null;
		subscribedHost = null;
	};

	const host = sdk.host;
	if (!host) {
		return null;
	}

	streamListener = sdk.onStreamData('stream-notify-user', handleStreamMessageReceived);

	try {
		// set the server that started this task
		subscribedHost = host;
		sdk.subscribeNotifyUser().catch((e: unknown) => console.log(e));
		roomsSubscription = { stop: () => stop() };
		return null;
	} catch (e) {
		log(e);
		return Promise.reject();
	}
}
