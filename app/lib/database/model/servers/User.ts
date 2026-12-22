import { Model } from '@nozbe/watermelondb';
import { field, json } from '@nozbe/watermelondb/decorators';

import type { ILoggedUser } from '~/definitions/ILoggedUser';

import { sanitizer } from '~/lib/database/utils';

export const LOGGED_USERS_TABLE = 'users';

export default class User extends Model {
	static table = LOGGED_USERS_TABLE;

	@field('token') declare token: string | null;

	@field('username') declare username: string | null;

	@field('name') declare name: string | null;

	@field('language') declare language: string | null;

	@field('status') declare status: ILoggedUser['status'] | null;

	@field('statusText') declare statusText: string | null;

	@json('roles', sanitizer, { memo: true }) declare roles: ILoggedUser['roles'];

	@field('avatar_etag') declare avatarETag: string | null;

	@field('show_message_in_main_thread') declare showMessageInMainThread: boolean | null;

	@field('is_from_webview') declare isFromWebView: boolean | null;

	@field('enable_message_parser_early_adoption') declare enableMessageParserEarlyAdoption: boolean | null;

	@field('nickname') declare nickname: string | null;

	@field('bio') declare bio: string | null;

	@field('require_password_change') declare requirePasswordChange: boolean | null;

	@json('sidebar_categories', sanitizer) declare sidebarCategories: ILoggedUser['sidebarCategories'];
}
