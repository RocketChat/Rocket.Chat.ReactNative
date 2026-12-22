import { Model } from '@nozbe/watermelondb';
import { date, field, json } from '@nozbe/watermelondb/decorators';

import type { IServer } from '~/definitions/IServer';
import { sanitizer } from '~/lib/database/utils';

export const SERVERS_TABLE = 'servers';

export default class Server extends Model {
	static table = SERVERS_TABLE;

	@field('name') declare name: string | null;

	@field('icon_url') declare iconURL: string | null;

	@field('use_real_name') declare useRealName: boolean | null;

	@field('file_upload_media_type_white_list') declare FileUpload_MediaTypeWhiteList: string | null;

	@field('file_upload_max_file_size') declare FileUpload_MaxFileSize: number | null;

	@date('rooms_updated_at') declare roomsUpdatedAt: Date | null;

	@field('version') declare version: string | null;

	@date('last_local_authenticated_session') declare lastLocalAuthenticatedSession: Date | null;

	@field('auto_lock') declare autoLock: boolean | null;

	@field('auto_lock_time') declare autoLockTime: number | null;

	@field('biometry') declare biometry: boolean | null;

	@field('unique_id') declare uniqueID: string | null;

	@field('enterprise_modules') declare enterpriseModules: IServer['enterpriseModules'] | null;

	@field('has_valid_license') declare hasValidLicense: boolean | null;

	@field('e2e_enable') declare E2E_Enable: boolean | null;

	@json('supported_versions', sanitizer, { memo: true }) declare supportedVersions: IServer['supportedVersions'];

	@date('supported_versions_warning_at') declare supportedVersionsWarningAt: Date | null;

	@date('supported_versions_updated_at') declare supportedVersionsUpdatedAt: Date | null;
}
