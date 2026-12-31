import EJSON from 'ejson';

import type { Serialized } from '~/definitions/rest/helpers';
import type { getRooms } from '../getRooms';

import { slugifyLikeString } from '~/lib/database/utils';
import { Encryption } from '~/lib/encryption';
import { store as reduxStore } from '~/lib/store/auxStore';
import findSubscriptionsRooms from './findSubscriptionsRooms';
import normalizeMessage from './normalizeMessage';
import { type ISubscription, type IServerSubscription } from '~/definitions/ISubscription';
import { type IServerRoom, type IRoom, type IOmnichannelRoom } from '~/definitions/IRoom';
import { compareServerVersion } from './compareServerVersion';

// eslint-disable-next-line complexity
export const merge = (
	subscription: ISubscription | IServerSubscription | Serialized<IServerSubscription>,
	roomInput?: IRoom | IServerRoom | IOmnichannelRoom | Serialized<IServerRoom>
): ISubscription => {
	const serverVersion = reduxStore.getState().server.version as string;
	const mergedSubscription: ISubscription = EJSON.fromJSONValue(subscription);
	mergedSubscription.category = subscription.category;

	if (roomInput) {
		const room: IRoom | IServerRoom | IOmnichannelRoom = EJSON.fromJSONValue(roomInput);
		if (room?._updatedAt) {
			mergedSubscription.lastMessage = normalizeMessage(room.lastMessage);
			mergedSubscription.description = room.description;
			mergedSubscription.topic = room.topic;
			mergedSubscription.announcement = room.announcement;
			mergedSubscription.reactWhenReadOnly = room.reactWhenReadOnly;
			mergedSubscription.archived = room.archived || false;
			mergedSubscription.joinCodeRequired = room.joinCodeRequired;
			mergedSubscription.jitsiTimeout = room.jitsiTimeout;
			mergedSubscription.usernames = room.usernames;
			mergedSubscription.uids = room.uids;
		}

		if (compareServerVersion(serverVersion, 'lowerThan', '3.7.0')) {
			const updatedAt = room?._updatedAt ? new Date(room._updatedAt) : null;
			// @ts-ignore
			const lastMessageTs = mergedSubscription?.lastMessage?.ts ? new Date(mergedSubscription.lastMessage.ts) : null;
			// @ts-ignore
			// If all parameters are null it will return zero, if only one is null it will return its timestamp only.
			// "It works", but it's not the best solution. It does not accept "Date" as a parameter, but it works.
			mergedSubscription.roomUpdatedAt = Math.max(updatedAt, lastMessageTs);
		} else {
			// https://github.com/RocketChat/Rocket.Chat/blob/develop/app/ui-sidenav/client/roomList.js#L180
			const lastRoomUpdate = room?.lm || mergedSubscription.ts || mergedSubscription._updatedAt;
			// @ts-ignore Same as above scenario
			mergedSubscription.roomUpdatedAt = mergedSubscription.lr
				? // @ts-ignore Same as above scenario
					Math.max(new Date(mergedSubscription.lr), new Date(lastRoomUpdate))
				: lastRoomUpdate;
		}
		mergedSubscription.ro = room?.ro ?? false;
		if (room && 'broadcast' in room) {
			mergedSubscription.broadcast = room?.broadcast;
		}
		mergedSubscription.encrypted = room?.encrypted;
		mergedSubscription.e2eKeyId = room?.e2eKeyId;
		mergedSubscription.usersWaitingForE2EKeys = room?.usersWaitingForE2EKeys;
		mergedSubscription.avatarETag = room?.avatarETag;
		mergedSubscription.teamId = room?.teamId;
		mergedSubscription.teamMain = room?.teamMain;
		mergedSubscription.federated = room?.federated;
		if (room && 'abacAttributes' in room) {
			mergedSubscription.abacAttributes = room.abacAttributes || [];
		}
		if (!mergedSubscription.roles || !mergedSubscription.roles.length) {
			mergedSubscription.roles = [];
		}
		if (!mergedSubscription.ignored?.length) {
			mergedSubscription.ignored = [];
		}
		if (room?.muted?.length) {
			mergedSubscription.muted = room.muted.filter(muted => !!muted);
		} else {
			mergedSubscription.muted = [];
		}
		if (room?.unmuted?.length) {
			mergedSubscription.unmuted = room.unmuted.filter(unmuted => !!unmuted);
		} else {
			mergedSubscription.unmuted = [];
		}
		if (room?.v) {
			mergedSubscription.visitor = room.v;
		}
		if (room?.departmentId) {
			mergedSubscription.departmentId = room.departmentId;
		}
		if (room?.servedBy) {
			mergedSubscription.servedBy = room.servedBy;
		}
		if (room?.livechatData) {
			mergedSubscription.livechatData = room.livechatData;
		}
		if (room?.tags) {
			mergedSubscription.tags = room.tags;
		}
		mergedSubscription.sysMes = room?.sysMes;
		if (room && 'source' in room) {
			mergedSubscription.source = room?.source;
		}
		if (room && 'usersCount' in room) {
			mergedSubscription.usersCount = room.usersCount;
		}

		if (room && 'federation' in room) {
			mergedSubscription.federation = room.federation;
		}
	}

	if (!mergedSubscription.name) {
		mergedSubscription.name = mergedSubscription.fname as string;
	}

	if (!mergedSubscription.autoTranslate) {
		mergedSubscription.autoTranslate = false;
	}

	mergedSubscription.status = mergedSubscription.status ?? undefined;
	mergedSubscription.inviter = mergedSubscription.inviter ?? undefined;
	mergedSubscription.blocker = !!mergedSubscription.blocker;
	mergedSubscription.blocked = !!mergedSubscription.blocked;
	mergedSubscription.hideMentionStatus = !!mergedSubscription.hideMentionStatus;
	mergedSubscription.sanitizedFname = slugifyLikeString(mergedSubscription.fname || mergedSubscription.name);

	if (!mergedSubscription.E2ESuggestedKey) {
		mergedSubscription.E2ESuggestedKey = null;
	}
	return mergedSubscription;
};

type RoomSync = Awaited<ReturnType<typeof getRooms>>;

export default async function mergeSubscriptionsRooms(
	serverSubscriptions: RoomSync[0],
	serverRooms: RoomSync[1]
): Promise<ISubscription[]> {
	const subscriptions = serverSubscriptions.update;
	const rooms = serverRooms.update;

	const allSubscriptions = await findSubscriptionsRooms(subscriptions, rooms);
	const roomsById = new Map<string, typeof rooms>();
	for (let index = rooms.length - 1; index >= 0; index--) {
		const room = rooms[index];
		const matches = roomsById.get(room._id);
		if (matches) {
			matches.push(room);
		} else {
			roomsById.set(room._id, [room]);
		}
	}
	const mergedSubscriptions = allSubscriptions.map(subscription => merge(subscription, roomsById.get(subscription.rid)?.pop()));
	// Decrypt all subscriptions missing decryption
	const decryptedSubscriptions = (await Encryption.decryptSubscriptions(mergedSubscriptions)) as ISubscription[];

	return decryptedSubscriptions;
}
