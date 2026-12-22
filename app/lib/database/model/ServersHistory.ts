import { Model } from '@nozbe/watermelondb';
import { date, field, readonly } from '@nozbe/watermelondb/decorators';

export const SERVERS_HISTORY_TABLE = 'servers_history';

export default class ServersHistory extends Model {
	static table = SERVERS_HISTORY_TABLE;

	@field('url') declare url: string;

	@field('username') declare username: string | null;

	@readonly @date('updated_at') declare readonly updatedAt: Date;

	@field('icon_url') declare iconURL: string | null;
}
