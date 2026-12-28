import { Model } from '@nozbe/watermelondb';
import { field, json } from '@nozbe/watermelondb/decorators';

import { sanitizer } from '../utils';

export const USERS_TABLE = 'users';

export default class User extends Model {
	static table = USERS_TABLE;

	@field('_id') declare _id: string;

	@field('name') declare name: string | null;

	@field('username') declare username: string;

	@field('avatar_etag') declare avatarETag: string | null;

	@json('roles', sanitizer, { memo: true }) declare roles: undefined;
}
