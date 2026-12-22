import { Model } from '@nozbe/watermelondb';
import { date, json } from '@nozbe/watermelondb/decorators';

import type { IPermission } from '~/definitions/IPermission';

import { sanitizer } from '../utils';

export const PERMISSIONS_TABLE = 'permissions';

export default class Permission extends Model {
	static table = PERMISSIONS_TABLE;

	@json('roles', sanitizer, { memo: true }) declare roles: IPermission['roles'] | undefined;

	@date('_updated_at') declare _updatedAt: Date | null;
}
