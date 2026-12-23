import { Model, type Relation } from '@nozbe/watermelondb';
import { field, relation } from '@nozbe/watermelondb/decorators';

import type { Associations } from '@nozbe/watermelondb/Model';
import type Subscription from './Subscription';

export const UPLOADS_TABLE = 'uploads';

export default class Upload extends Model {
	static table = UPLOADS_TABLE;

	static associations: Associations = {
		subscriptions: { type: 'belongs_to', key: 'rid' }
	};

	@field('path') declare path: string | null;

	@relation('subscriptions', 'rid') declare subscription: Relation<Subscription>;

	@field('name') declare name: string | null;

	@field('tmid') declare tmid: string | null;

	@field('description') declare description: string | null;

	@field('size') declare size: number;

	@field('type') declare type: string | null;

	@field('store') declare store: string | null;

	@field('msg') declare msg: string | null;

	@field('progress') declare progress: number;

	@field('error') declare error: boolean;

	asPlain() {
		return {
			id: this.id,
			rid: this.subscription.id,
			path: this.path,
			name: this.name,
			tmid: this.tmid,
			description: this.description,
			size: this.size,
			type: this.type,
			store: this.store,
			msg: this.msg
		};
	}
}
