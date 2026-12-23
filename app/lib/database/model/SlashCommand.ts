import { Model } from '@nozbe/watermelondb';
import { field } from '@nozbe/watermelondb/decorators';

export const SLASH_COMMANDS_TABLE = 'slash_commands';

export default class SlashCommand extends Model {
	static table = SLASH_COMMANDS_TABLE;

	@field('params') declare params: string | null;

	@field('description') declare description: string | null;

	@field('client_only') declare clientOnly: boolean | null;

	@field('provides_preview') declare providesPreview: boolean | null;

	@field('app_id') declare appId: string | null;
}
