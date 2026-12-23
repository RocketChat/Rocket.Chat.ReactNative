import { Model, type Relation } from '@nozbe/watermelondb';
import { date, field, json, relation } from '@nozbe/watermelondb/decorators';

import type { Associations } from '@nozbe/watermelondb/Model';
import type { IMessage } from '~/definitions/IMessage';
import type Subscription from './Subscription';

import { sanitizer } from '../utils';
import { sanitizeLocation } from '~/lib/methods/helpers/location';

export const MESSAGES_TABLE = 'messages';

export default class Message extends Model {
	static table = MESSAGES_TABLE;

	static associations: Associations = {
		subscriptions: { type: 'belongs_to', key: 'rid' }
	};

	@field('msg') declare msg: string | null;

	@field('t') declare t: IMessage['t'] | null;

	@date('ts') declare ts: Date;

	@json('u', sanitizer, { memo: true }) declare u: IMessage['u'] | undefined;

	@relation('subscriptions', 'rid') declare subscription: Relation<Subscription>;

	@field('alias') declare alias: string | null;

	@json('parse_urls', sanitizer, { memo: true }) declare parseUrls: IMessage['parseUrls'];

	@field('groupable') declare groupable: boolean | null;

	@field('avatar') declare avatar: string | null;

	@field('emoji') declare emoji: string | null;

	@json('attachments', sanitizer, { memo: true }) declare attachments: IMessage['attachments'];

	@json('urls', sanitizer, { memo: true }) declare urls: IMessage['urls'];

	@date('_updated_at') declare _updatedAt: Date;

	@field('status') declare status: number | null;

	@field('pinned') declare pinned: boolean | null;

	@field('starred') declare starred: boolean | null;

	@json('edited_by', sanitizer, { memo: true }) declare editedBy: IMessage['editedBy'];

	@json('reactions', sanitizer, { memo: true }) declare reactions: IMessage['reactions'];

	@field('role') declare role: string | null;

	@field('drid') declare drid: string | null;

	@field('dcount') declare dcount: number | null;

	@date('dlm') declare dlm: Date | null;

	@field('tmid') declare tmid: string | null;

	@field('tcount') declare tcount: number | null;

	@date('tlm') declare tlm: Date | null;

	@json('replies', sanitizer, { memo: true }) declare replies: IMessage['replies'];

	@json('mentions', sanitizer, { memo: true }) declare mentions: IMessage['mentions'];

	@json('channels', sanitizer, { memo: true }) declare channels: IMessage['channels'];

	@field('unread') declare unread: boolean | null;

	@field('auto_translate') declare autoTranslate: boolean | null;

	@json('translations', sanitizer, { memo: true }) declare translations: IMessage['translations'];

	@field('tmsg') declare tmsg: string | null;

	@json('blocks', sanitizer, { memo: true }) declare blocks: IMessage['blocks'];

	@field('e2e') declare e2e: NonNullable<IMessage['e2e']> | null;

	@field('tshow') declare tshow: boolean | null;

	@json('md', sanitizer, { memo: true }) declare md: IMessage['md'];

	@json('content', sanitizer, { memo: true }) declare content: IMessage['content'];

	@json('location', sanitizeLocation, { memo: true }) declare location: IMessage['location'];

	@field('comment') declare comment: string | null;

	asPlain() {
		return {
			id: this.id,
			rid: this.subscription.id,
			msg: this.msg,
			t: this.t,
			ts: this.ts,
			u: this.u,
			alias: this.alias,
			parseUrls: this.parseUrls,
			groupable: this.groupable,
			avatar: this.avatar,
			emoji: this.emoji,
			attachments: this.attachments,
			urls: this.urls,
			_updatedAt: this._updatedAt,
			status: this.status,
			pinned: this.pinned,
			starred: this.starred,
			editedBy: this.editedBy,
			reactions: this.reactions,
			role: this.role,
			drid: this.drid,
			dcount: this.dcount,
			dlm: this.dlm,
			tmid: this.tmid,
			tcount: this.tcount,
			tlm: this.tlm,
			replies: this.replies,
			mentions: this.mentions,
			channels: this.channels,
			unread: this.unread,
			autoTranslate: this.autoTranslate,
			translations: this.translations,
			tmsg: this.tmsg,
			blocks: this.blocks,
			e2e: this.e2e,
			tshow: this.tshow,
			md: this.md,
			content: this.content,
			comment: this.comment,
			location: this.location
		};
	}
}
