import { Q } from '@nozbe/watermelondb';

import type { Serialized } from '~/definitions/rest/helpers';
import { type IServerSubscription } from '~/definitions/ISubscription';
import { type IServerRoom } from '~/definitions/IRoom';
import database from '~/lib/database';

export default async function findSubscriptionsRooms(
	subscriptions: (IServerSubscription | Serialized<IServerSubscription>)[],
	rooms: Pick<IServerRoom, '_id'>[]
) {
	let sub = subscriptions;
	try {
		const db = database.active;
		const subCollection = db.get('subscriptions');

		const subscribedRoomIds = new Set(subscriptions.map(subscription => subscription.rid));
		const roomIds = rooms.map(room => room._id).filter(id => !subscribedRoomIds.has(id));
		const existingSubs = await subCollection.query(Q.where('rid', Q.oneOf(roomIds))).fetch();
		const mappedExistingSubs = existingSubs.map(s => ({
			_id: s._id,
			f: s.f,
			t: s.t,
			ts: s.ts,
			ls: s.ls,
			name: s.name,
			fname: s.fname,
			rid: s.rid,
			open: s.open,
			alert: s.alert,
			unread: s.unread,
			userMentions: s.userMentions,
			roomUpdatedAt: s.roomUpdatedAt,
			ro: s.ro,
			lastOpen: s.lastOpen,
			description: s.description,
			announcement: s.announcement,
			bannerClosed: s.bannerClosed,
			topic: s.topic,
			blocked: s.blocked,
			blocker: s.blocker,
			reactWhenReadOnly: s.reactWhenReadOnly,
			archived: s.archived,
			joinCodeRequired: s.joinCodeRequired,
			muted: s.muted,
			unmuted: s.unmuted,
			broadcast: s.broadcast,
			prid: s.prid,
			draftMessage: s.draftMessage,
			lastThreadSync: s.lastThreadSync,
			jitsiTimeout: s.jitsiTimeout,
			autoTranslate: s.autoTranslate,
			autoTranslateLanguage: s.autoTranslateLanguage,
			lastMessage: s.lastMessage,
			usernames: s.usernames,
			uids: s.uids,
			visitor: s.visitor,
			departmentId: s.departmentId,
			servedBy: s.servedBy,
			livechatData: s.livechatData,
			tags: s.tags,
			encrypted: s.encrypted,
			e2eKeyId: s.e2eKeyId,
			E2EKey: s.E2EKey,
			avatarETag: s.avatarETag,
			roles: s.roles,
			category: s.category
		}));
		// Assign
		sub = subscriptions.concat(mappedExistingSubs as unknown as IServerSubscription);
	} catch {
		// do nothing
	}

	return sub;
}
