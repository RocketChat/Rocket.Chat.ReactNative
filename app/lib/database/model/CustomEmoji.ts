import { Model } from '@nozbe/watermelondb';
import { date, field, json } from '@nozbe/watermelondb/decorators';

import type { ICustomEmojiModel } from '~/definitions/IEmoji';

import { sanitizer } from '../utils';

export const CUSTOM_EMOJIS_TABLE = 'custom_emojis';

export default class CustomEmoji extends Model {
	static table = CUSTOM_EMOJIS_TABLE;

	@field('name') declare name: string | null;

	@json('aliases', sanitizer, { memo: true }) declare aliases: ICustomEmojiModel['aliases'];

	@field('extension') declare extension: string;

	@date('_updated_at') declare _updatedAt: Date;
}
