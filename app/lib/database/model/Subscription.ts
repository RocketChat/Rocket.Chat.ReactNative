import { Model, type Query } from '@nozbe/watermelondb';
import { children, date, field, json } from '@nozbe/watermelondb/decorators';

import type { Associations } from '@nozbe/watermelondb/Model';
import type { ISubscription } from '~/definitions/ISubscription';
import type Message from './Message';
import type Thread from './Thread';
import type ThreadMessage from './ThreadMessage';

import { sanitizer } from '../utils';

export const SUBSCRIPTIONS_TABLE = 'subscriptions';

export default class Subscription extends Model {
	static table = SUBSCRIPTIONS_TABLE;

	static associations: Associations = {
		messages: { type: 'has_many', foreignKey: 'rid' },
		threads: { type: 'has_many', foreignKey: 'rid' },
		thread_messages: { type: 'has_many', foreignKey: 'subscription_id' },
		uploads: { type: 'has_many', foreignKey: 'rid' }
	};

	@field('_id') declare _id: string;

	@field('f') declare f: boolean;

	@field('t') declare t: ISubscription['t'];

	@date('ts') declare ts: Date;

	@date('ls') declare ls: Date;

	@field('name') declare name: string;

	@field('fname') declare fname: string;

	@field('sanitized_fname') declare sanitizedFname: string | null;

	@field('rid') declare rid: string;

	@field('open') declare open: boolean;

	@field('alert') declare alert: boolean;

	@json('roles', sanitizer, { memo: true }) declare roles: ISubscription['roles'];

	@field('unread') declare unread: number;

	@field('user_mentions') declare userMentions: number;

	@field('group_mentions') declare groupMentions: number;

	@json('tunread', sanitizer, { memo: true }) declare tunread: ISubscription['tunread'] | undefined;

	@json('tunread_user', sanitizer, { memo: true }) declare tunreadUser: ISubscription['tunreadUser'];

	@json('tunread_group', sanitizer, { memo: true }) declare tunreadGroup: ISubscription['tunreadGroup'];

	@date('room_updated_at') declare roomUpdatedAt: Date;

	@field('ro') declare ro: boolean;

	@date('last_open') declare lastOpen: Date | null;

	@field('description') declare description: string | null;

	@field('announcement') declare announcement: string | null;

	@field('banner_closed') declare bannerClosed: boolean | null;

	@field('topic') declare topic: string | null;

	@field('blocked') declare blocked: boolean | null;

	@field('blocker') declare blocker: boolean | null;

	@field('react_when_read_only') declare reactWhenReadOnly: boolean | null;

	@field('archived') declare archived: boolean;

	@field('join_code_required') declare joinCodeRequired: boolean | null;

	@field('notifications') declare notifications: undefined;

	@json('muted', sanitizer, { memo: true }) declare muted: ISubscription['muted'];

	@json('unmuted', sanitizer, { memo: true }) declare unmuted: ISubscription['unmuted'];

	@json('ignored', sanitizer, { memo: true }) declare ignored: ISubscription['ignored'];

	@field('broadcast') declare broadcast: boolean | null;

	@field('prid') declare prid: string | null;

	@field('draft_message') declare draftMessage: string | null;

	@date('last_thread_sync') declare lastThreadSync: Date | null;

	@date('jitsi_timeout') declare jitsiTimeout: Date | null;

	@field('auto_translate') declare autoTranslate: boolean | null;

	@field('auto_translate_language') declare autoTranslateLanguage: string;

	@json('last_message', sanitizer, { memo: true }) declare lastMessage: ISubscription['lastMessage'];

	@children('messages') declare messages: Query<Message>;

	@children('threads') declare threads: Query<Thread>;

	@children('thread_messages') declare threadMessages: Query<ThreadMessage>;

	@field('hide_unread_status') declare hideUnreadStatus: boolean | null;

	@field('hide_mention_status') declare hideMentionStatus: boolean | null;

	@json('sys_mes', sanitizer, { memo: true }) declare sysMes: ISubscription['sysMes'];

	@json('uids', sanitizer, { memo: true }) declare uids: ISubscription['uids'];

	@json('usernames', sanitizer, { memo: true }) declare usernames: ISubscription['usernames'];

	@json('visitor', sanitizer, { memo: true }) declare visitor: ISubscription['visitor'];

	@field('department_id') declare departmentId: string | null;

	@json('served_by', sanitizer, { memo: true }) declare servedBy: ISubscription['servedBy'];

	@json('livechat_data', sanitizer, { memo: true }) declare livechatData: Record<string, unknown> | undefined;

	@json('tags', sanitizer, { memo: true }) declare tags: ISubscription['tags'];

	@field('e2e_key') declare E2EKey: string | null;

	@json('old_room_keys', sanitizer, { memo: true }) declare oldRoomKeys: ISubscription['oldRoomKeys'];

	@field('e2e_suggested_key') declare E2ESuggestedKey: string | null;

	@field('encrypted') declare encrypted: boolean | null;

	@field('e2e_key_id') declare e2eKeyId: string | null;

	@json('users_waiting_for_e2e_keys', sanitizer, { memo: true })
	declare usersWaitingForE2EKeys: ISubscription['usersWaitingForE2EKeys'];

	@field('avatar_etag') declare avatarETag: string | null;

	@field('team_id') declare teamId: string;

	@field('team_main') declare teamMain: boolean | null;

	@field('on_hold') declare onHold: boolean | null;

	@field('users_count') declare usersCount: number | null;

	@json('source', sanitizer, { memo: true }) declare source: ISubscription['source'];

	@field('disable_notifications') declare disableNotifications: boolean | null;

	@field('federated') declare federated: boolean | null;

	@field('category') declare category: string | null;

	@json('abac_attributes', sanitizer, { memo: true }) declare abacAttributes: ISubscription['abacAttributes'];

	@json('federation', sanitizer, { memo: true }) declare federation: ISubscription['federation'];

	@field('status') declare status: string | null;

	@json('inviter', sanitizer, { memo: true }) declare inviter: ISubscription['inviter'];

	asPlain() {
		return {
			_id: this._id,
			f: this.f,
			t: this.t,
			ts: this.ts,
			ls: this.ls,
			name: this.name,
			fname: this.fname,
			sanitizedFname: this.sanitizedFname,
			rid: this.rid,
			open: this.open,
			alert: this.alert,
			roles: this.roles,
			unread: this.unread,
			userMentions: this.userMentions,
			groupMentions: this.groupMentions,
			tunread: this.tunread,
			tunreadUser: this.tunreadUser,
			tunreadGroup: this.tunreadGroup,
			roomUpdatedAt: this.roomUpdatedAt,
			ro: this.ro,
			lastOpen: this.lastOpen,
			description: this.description,
			announcement: this.announcement,
			bannerClosed: this.bannerClosed,
			topic: this.topic,
			blocked: this.blocked,
			blocker: this.blocker,
			reactWhenReadOnly: this.reactWhenReadOnly,
			archived: this.archived,
			joinCodeRequired: this.joinCodeRequired,
			muted: this.muted,
			unmuted: this.unmuted,
			ignored: this.ignored,
			broadcast: this.broadcast,
			prid: this.prid,
			draftMessage: this.draftMessage,
			lastThreadSync: this.lastThreadSync,
			jitsiTimeout: this.jitsiTimeout,
			autoTranslate: this.autoTranslate,
			autoTranslateLanguage: this.autoTranslateLanguage,
			lastMessage: this.lastMessage,
			hideUnreadStatus: this.hideUnreadStatus,
			hideMentionStatus: this.hideMentionStatus,
			sysMes: this.sysMes,
			uids: this.uids,
			usernames: this.usernames,
			visitor: this.visitor,
			departmentId: this.departmentId,
			servedBy: this.servedBy,
			livechatData: this.livechatData,
			tags: this.tags,
			E2EKey: this.E2EKey,
			oldRoomKeys: this.oldRoomKeys,
			E2ESuggestedKey: this.E2ESuggestedKey,
			encrypted: this.encrypted,
			e2eKeyId: this.e2eKeyId,
			usersWaitingForE2EKeys: this.usersWaitingForE2EKeys,
			avatarETag: this.avatarETag,
			teamId: this.teamId,
			teamMain: this.teamMain,
			onHold: this.onHold,
			usersCount: this.usersCount,
			source: this.source,
			disableNotifications: this.disableNotifications,
			federated: this.federated,
			category: this.category,
			abacAttributes: this.abacAttributes,
			federation: this.federation,
			status: this.status,
			inviter: this.inviter
		};
	}
}
