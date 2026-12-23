import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

import database from '../..';
import Subscription from '../../model/Subscription';
import Message from '../../model/Message';
import appSchema from '../../schema/app';
import { observeSubscriptionByRoomId } from '../Subscription';

const tick = () => new Promise(resolve => setTimeout(resolve, 20));

describe('observeSubscriptionByRoomId', () => {
	it('follows the room subscription being created, changed, deleted and created again', async () => {
		const adapter = new LokiJSAdapter({ schema: appSchema, useWebWorker: false, useIncrementalIndexedDB: false });
		const db = new Database({ adapter, modelClasses: [Subscription, Message] });
		Object.assign(database, { active: db });
		const seen: ({ encrypted: boolean; federated: boolean } | null)[] = [];
		const subscription = observeSubscriptionByRoomId('R1').subscribe(s =>
			seen.push(s ? { encrypted: !!s.encrypted, federated: !!s.federated } : null)
		);
		await tick();

		const record = await db.write(() =>
			db.get<Subscription>('subscriptions').create(r => {
				r._raw.id = 'R1';
				r.encrypted = false;
			})
		);
		await tick();
		await db.write(() =>
			record.update(r => {
				r.encrypted = true;
			})
		);
		await tick();
		await db.write(() => record.destroyPermanently());
		await tick();
		await db.write(() =>
			db.get<Subscription>('subscriptions').create(r => {
				r._raw.id = 'R1';
				r.federated = true;
			})
		);
		await tick();
		subscription.unsubscribe();

		expect(seen[0]).toBeNull();
		expect(seen).toContainEqual({ encrypted: false, federated: false });
		expect(seen[seen.length - 1]).toEqual({ encrypted: false, federated: true });
		const encryptedAt = seen.findIndex(s => s?.encrypted === true);
		const deletedAt = seen.lastIndexOf(null);
		expect(encryptedAt).toBeGreaterThan(0);
		expect(deletedAt).toBeGreaterThan(encryptedAt);
	});

	it('emits null instead of erroring when the database cannot be queried', () => {
		Object.assign(database, {
			active: {
				get: () => {
					throw new Error('no database');
				}
			}
		});
		const next = jest.fn();
		const error = jest.fn();

		observeSubscriptionByRoomId('R1').subscribe({ next, error });

		expect(error).not.toHaveBeenCalled();
		expect(next).toHaveBeenCalledWith(null);
	});
});
