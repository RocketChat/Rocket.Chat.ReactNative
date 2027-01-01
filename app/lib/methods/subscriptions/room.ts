import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import EJSON from 'ejson';
import throttle from 'lodash/throttle';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { Q } from '@nozbe/watermelondb';
import type Model from '@nozbe/watermelondb/Model';
import { type ISubscription } from '@rocket.chat/sdk/interfaces';

import log from '../helpers/log';
import protectedFunction from '../helpers/protectedFunction';
import buildMessage from '../helpers/buildMessage';
import database from '~/lib/database';
import { getMessageById } from '~/lib/database/services/Message';
import { getThreadById } from '~/lib/database/services/Thread';
import { getThreadMessageById } from '~/lib/database/services/ThreadMessage';
import { store as reduxStore } from '~/lib/store/auxStore';
import { addUserTyping, clearUserTyping, removeUserTyping } from '~/actions/usersTyping';
import { debounce } from '../helpers/debounce';
import { emitter } from '../helpers/emitter';
import { subscribeRoom, unsubscribeRoom } from '~/actions/room';
import { Encryption } from '~/lib/encryption';
import { type IMessage, type TMessageModel } from '~/definitions/IMessage';
import { type TThreadMessageModel } from '~/definitions/IThreadMessage';
import { type TThreadModel } from '~/definitions/IThread';
import { type IDeleteMessageBulkParams } from '~/definitions/IDeleteMessageBulkParams';
import { type IDDPMessage } from '~/definitions/IDDPMessage';
import sdk from '~/lib/services/sdk';
import { clearUnread, observeUnread, sendRead } from '../readMessages';
import { loadMissedMessages } from '../loadMissedMessages';
import markMessagesRead from '../helpers/markMessagesRead';

const READ_REQUEST_INTERVAL = 10000;

const updateUserTyping = (rid: string, name: string, isTyping: boolean) => {
	const {
		login: { user },
		settings: { UI_Use_Real_Name },
		room: { subscribedRoom }
	} = reduxStore.getState();
	if (subscribedRoom !== rid || name === user[UI_Use_Real_Name ? 'name' : 'username']) return;
	reduxStore.dispatch(isTyping ? addUserTyping(name) : removeUserTyping(name));
};

export default class RoomSubscription {
	private rid: string;
	private readonly workspaceHost = sdk.host;
	private isAlive: boolean;
	private promises?: Promise<(ISubscription | undefined)[]>;
	private connectedListener?: Promise<any>;
	private disconnectedListener?: Promise<any>;
	private notifyRoomListener?: Promise<any>;
	private messageReceivedListener?: Promise<any>;
	private appStateListener?: NativeEventSubscription;
	private unreadObserver?: { unsubscribe: () => void };
	private isReadWaiting = false;
	private receivedMessageIds = new Set<string>();

	constructor(rid: string) {
		this.rid = rid;
		this.isAlive = true;
	}

	subscribe = async () => {
		console.log(`[RCRN] Subscribing to room ${this.rid}`);
		if (this.promises) {
			await this.unsubscribe();
		}
		this.promises = sdk.subscribeRoom(this.rid);

		this.connectedListener = sdk.onStreamData('connected', this.handleReconnection);
		this.disconnectedListener = sdk.onStreamData('close', this.handleConnection);
		this.notifyRoomListener = sdk.onStreamData('stream-notify-room', this.handleNotifyRoomReceived);
		this.messageReceivedListener = sdk.onStreamData('stream-room-messages', this.handleMessageReceived);
		this.appStateListener = AppState.addEventListener('change', this.handleAppStateChange);
		this.unreadObserver = observeUnread(this.rid, this.handleUnread);
		if (!this.isAlive) {
			await this.unsubscribe();
		}

		reduxStore.dispatch(subscribeRoom(this.rid));
	};

	unsubscribe = async () => {
		console.log(`[RCRN] Unsubscribing from room ${this.rid}`);
		this.requestRead.flush();
		this.isAlive = false;
		this.appStateListener?.remove();
		this.unreadObserver?.unsubscribe();
		reduxStore.dispatch(unsubscribeRoom(this.rid));
		if (this.promises) {
			try {
				const subscriptions = (await this.promises) || [];
				subscriptions.forEach(sub => sub?.unsubscribe().catch(() => console.log('unsubscribeRoom')));
			} catch (e) {
				// do nothing
			}
		}
		reduxStore.dispatch(clearUserTyping());
		this.removeListener(this.connectedListener);
		this.removeListener(this.disconnectedListener);
		this.removeListener(this.notifyRoomListener);
		this.removeListener(this.messageReceivedListener);
	};

	removeListener = async (promise?: Promise<any>): Promise<void> => {
		if (promise) {
			try {
				const listener = await promise;
				listener.stop();
			} catch (e) {
				// do nothing
			}
		}
	};

	handleConnection = async () => {
		try {
			reduxStore.dispatch(clearUserTyping());
			await loadMissedMessages({ rid: this.rid });
			this.read();
		} catch (e) {
			log(e);
		}
	};

	handleReconnection = async () => {
		await this.handleConnection();
		if (this.isAlive) {
			emitter.emit('roomReconnected', this.rid);
		}
	};

	handleNotifyRoomReceived = protectedFunction(async (ddpMessage: IDDPMessage) => {
		const [_rid, ev] = ddpMessage.fields.eventName.split('/');
		if (this.rid !== _rid) {
			return;
		}
		if (ev === 'typing') {
			const [name, typing] = ddpMessage.fields.args;
			updateUserTyping(_rid, name, !!typing);
		} else if (ev === 'user-activity') {
			const [name, activities] = ddpMessage.fields.args;
			if (activities?.includes('user-typing')) {
				updateUserTyping(_rid, name, true);
			} else if (!activities?.length) {
				updateUserTyping(_rid, name, false);
			}
		} else if (ev === 'videoconf') {
			emitter.emit('videoConfUpdated', ddpMessage.fields.args[0]);
		} else if (ev === 'deleteMessage') {
			await this.deleteMessage(ddpMessage);
		} else if (ev === 'deleteMessageBulk') {
			await this.deleteMessageBulk(ddpMessage);
		} else if (ev === 'messagesRead') {
			const lastOpen = ddpMessage.fields.args[0]?.until?.$date;
			await markMessagesRead({ rid: this.rid, lastOpen });
		}
	});

	deleteMessage = async (ddpMessage: IDDPMessage) => {
		if (ddpMessage && ddpMessage.fields && ddpMessage.fields.args.length > 0) {
			try {
				const { _id } = ddpMessage.fields.args[0];
				const db = database.active;
				const prepareDestroyIfFound = (collection: { find: (id: string) => Promise<Model> }) =>
					collection.find(_id).then(
						record => record.prepareDestroyPermanently(),
						() => undefined
					);
				await db.write(async () => {
					const preparedRecords = await Promise.all(
						[db.get('messages'), db.get('threads'), db.get('thread_messages')].map(prepareDestroyIfFound)
					);
					await db.batch(...preparedRecords);
				});
			} catch (e) {
				log(e);
			}
		}
	};

	deleteMessageBulk = async (ddpMessage: IDDPMessage) => {
		try {
			const { rid, excludePinned, ignoreDiscussion, ts, users, ids } = ddpMessage.fields.args[0] as IDeleteMessageBulkParams;
			const { $gt, $lt, $gte, $lte } = ts || {};
			const db = database.active;

			const query: Q.Clause[] = [Q.where('rid', rid)];

			if ($gt?.$date && $lt?.$date) {
				query.push(Q.where('ts', Q.gt($gt.$date)), Q.where('ts', Q.lt($lt.$date)));
			}

			if ($gte?.$date && $lte?.$date) {
				query.push(Q.where('ts', Q.gte($gte.$date)), Q.where('ts', Q.lte($lte.$date)));
			}

			users.forEach((user: string) => {
				query.push(Q.where('u', Q.like(`%\"username\":\"${user}\",%`)));
			});

			if (excludePinned) {
				query.push(Q.or(Q.where('pinned', false), Q.where('pinned', null)));
			}

			if (ignoreDiscussion) {
				query.push(Q.where('drid', null));
			}

			if (ids) {
				query.push(Q.where('id', Q.oneOf(ids)));
			}

			const messages = await db
				.get('messages')
				.query(...query)
				.fetch();

			await db.write(async () => {
				await db.batch(...messages.map(message => message.prepareDestroyPermanently()));
			});
		} catch (e) {
			log(e);
		}
	};

	isOnOpenedWorkspace = () => sdk.host === this.workspaceHost;

	requestRead = throttle(() => {
		this.isReadWaiting = false;
		if (this.isOnOpenedWorkspace()) {
			sendRead(this.rid);
		}
	}, READ_REQUEST_INTERVAL);

	read = debounce(() => {
		if (!this.isAlive || !this.isOnOpenedWorkspace()) {
			return;
		}
		clearUnread(this.rid);
		this.isReadWaiting = true;
		this.requestRead();
	}, 300);

	handleUnread = () => {
		if (this.isReadWaiting && this.isOnOpenedWorkspace()) {
			clearUnread(this.rid);
		}
	};

	handleAppStateChange = (appState: AppStateStatus) => {
		if (appState === 'background') {
			this.requestRead.flush();
		}
	};

	updateMessage = async (message: IMessage): Promise<void> => {
		if (this.rid !== message.rid) {
			return;
		}

		const db = database.active;
		const msgCollection = db.get('messages');
		const threadsCollection = db.get('threads');
		const threadMessagesCollection = db.get('thread_messages');

		// Decrypt the message if necessary
		message = (await Encryption.decryptMessage(message)) as IMessage;

		// Serialize reads, prepares and the batch under the writer lock so concurrent stream
		// events for the same id can't call prepareUpdate on a record with pending changes.
		await db.write(async () => {
			const batch: TMessageModel[] | TThreadModel[] | TThreadMessageModel[] = [];

			// Create or update message
			try {
				const messageRecord = await getMessageById(message._id);
				if (messageRecord) {
					if (messageRecord.t === 'e2e' && message.attachments) {
						message.attachments = message.attachments?.map(att => {
							const existing = messageRecord.attachments?.find(
								a =>
									(a.image_url && a.image_url === att.image_url) ||
									(a.video_url && a.video_url === att.video_url) ||
									(a.audio_url && a.audio_url === att.audio_url) ||
									(a.thumb_url && a.thumb_url === att.thumb_url)
							);

							return {
								...att,
								e2e: existing?.e2e,
								title_link: existing?.e2e === 'done' ? existing?.title_link : att.title_link
							};
						});
					}
					batch.push(
						messageRecord.prepareUpdate(
							protectedFunction((m: TMessageModel) => {
								const { urls } = m;
								Object.assign(m, message);

								if (!message.urls?.length && urls?.length) {
									m.urls = urls;
								}
							})
						)
					);
				} else {
					batch.push(
						msgCollection.prepareCreate(
							protectedFunction((m: TMessageModel) => {
								m._raw = sanitizedRaw({ id: message._id }, msgCollection.schema);
								if (m.subscription) m.subscription.id = this.rid;
								Object.assign(m, message);
							})
						)
					);
				}
			} catch (e) {
				log(e);
			}

			// Create or update thread
			if (message.tlm) {
				try {
					const threadRecord = await getThreadById(message._id);
					if (threadRecord) {
						batch.push(
							threadRecord.prepareUpdate(
								protectedFunction((t: TThreadModel) => {
									const { urls } = t;
									Object.assign(t, message);

									if (!message.urls?.length && urls?.length) {
										t.urls = urls;
									}
								})
							)
						);
					} else {
						batch.push(
							threadsCollection.prepareCreate(
								protectedFunction((t: TThreadModel) => {
									t._raw = sanitizedRaw({ id: message._id }, threadsCollection.schema);
									if (t.subscription) t.subscription.id = this.rid;
									Object.assign(t, message);
								})
							)
						);
					}
				} catch (e) {
					log(e);
				}
			}

			// Create or update thread message
			if (message.tmid) {
				try {
					const threadMessageRecord = await getThreadMessageById(message._id);
					if (threadMessageRecord) {
						batch.push(
							threadMessageRecord.prepareUpdate(
								protectedFunction((tm: TThreadMessageModel) => {
									const { urls } = tm;
									Object.assign(tm, message);

									if (!message.urls?.length && urls?.length) {
										tm.urls = urls;
									}
									if (message.tmid) {
										tm.rid = message.tmid;
										delete tm.tmid;
									}
								})
							)
						);
					} else {
						batch.push(
							threadMessagesCollection.prepareCreate(
								protectedFunction((tm: TThreadMessageModel) => {
									tm._raw = sanitizedRaw({ id: message._id }, threadMessagesCollection.schema);
									Object.assign(tm, message);
									if (tm.subscription) {
										tm.subscription.id = this.rid;
									}
									if (message.tmid) {
										tm.rid = message.tmid;
										delete tm.tmid;
									}
								})
							)
						);
					}
				} catch (e) {
					log(e);
				}
			}

			await db.batch(...batch);
		});
	};

	handleMessageReceived = async (ddpMessage: IDDPMessage) => {
		try {
			const message = buildMessage(EJSON.fromJSONValue(ddpMessage.fields.args[0])) as IMessage;
			if (message.rid !== this.rid) {
				return;
			}
			await this.updateMessage(message);
			if (!this.receivedMessageIds.has(message._id)) {
				this.receivedMessageIds.add(message._id);
				this.read();
			}
		} catch (e) {
			log(e);
		}
	};
}
