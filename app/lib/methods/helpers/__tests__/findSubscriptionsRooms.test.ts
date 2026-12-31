import { Q } from '@nozbe/watermelondb';

import database from '~/lib/database';
import { type IServerRoom } from '~/definitions/IRoom';
import { type IServerSubscription } from '~/definitions/ISubscription';
import findSubscriptionsRooms from '../findSubscriptionsRooms';

const storedSubscription = { _id: 'sub-1', rid: 'room-1', name: 'general', category: 'work' };

jest.mock('~/lib/database', () => ({
	active: {
		get: () => ({
			query: mockQuery
		})
	}
}));

const mockQuery = jest.fn(() => ({ fetch: () => Promise.resolve([storedSubscription]) }));

describe('findSubscriptionsRooms', () => {
	it('fetches only Rooms missing a Subscription update and preserves the stored category', async () => {
		const incomingSubscription = { _id: 'sub-2', rid: 'room-2', name: 'random' } as IServerSubscription;
		const rooms = [{ _id: 'room-1' }, { _id: 'room-2' }] as IServerRoom[];

		const subscriptions = await findSubscriptionsRooms([incomingSubscription], rooms);

		expect(database.active.get('subscriptions').query).toHaveBeenCalledWith(Q.where('rid', Q.oneOf(['room-1'])));
		expect(subscriptions).toEqual([incomingSubscription, expect.objectContaining(storedSubscription)]);
	});
});
