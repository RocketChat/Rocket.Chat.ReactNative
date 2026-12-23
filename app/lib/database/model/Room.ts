import { Model } from '@nozbe/watermelondb';
import { field, json } from '@nozbe/watermelondb/decorators';

import type { IRoom } from '~/definitions/IRoom';

import { sanitizer } from '../utils';

export const ROOMS_TABLE = 'rooms';

export default class Room extends Model {
	static table = ROOMS_TABLE;

	@json('custom_fields', sanitizer, { memo: true }) declare customFields: IRoom['customFields'] | undefined;

	@field('broadcast') declare broadcast: boolean;

	@field('encrypted') declare encrypted: boolean;

	@field('e2e_key_id') declare e2eKeyId: string | null;

	@field('ro') declare ro: boolean;

	@json('v', sanitizer, { memo: true }) declare v: IRoom['v'];

	@json('served_by', sanitizer, { memo: true }) declare servedBy: IRoom['servedBy'];

	@field('department_id') declare departmentId: string | null;

	@json('livechat_data', sanitizer, { memo: true }) declare livechatData: Record<string, unknown> | undefined;

	@json('tags', sanitizer, { memo: true }) declare tags: IRoom['tags'];

	@field('avatar_etag') declare avatarETag: string | null;
}
