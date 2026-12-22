import { Model } from '@nozbe/watermelondb';
import { date, field, json } from '@nozbe/watermelondb/decorators';

import { sanitizer } from '../utils';

export const SETTINGS_TABLE = 'settings';

export default class Setting extends Model {
	static table = SETTINGS_TABLE;

	@field('value_as_string') declare valueAsString: string | null;

	@field('value_as_boolean') declare valueAsBoolean: boolean | null;

	@field('value_as_number') declare valueAsNumber: number | null;

	@json('value_as_array', sanitizer, { memo: true }) declare valueAsArray: ['valueAsArray'];

	@date('_updated_at') declare _updatedAt: Date | null;
}
