import { type IServerSubscription } from '~/definitions/ISubscription';
import mergeSubscriptionsRooms, { merge } from '../mergeSubscriptionsRooms';

type RoomSync = Parameters<typeof mergeSubscriptionsRooms>;

jest.mock('~/lib/database', () => ({
	active: { get: () => ({ query: () => ({ fetch: () => Promise.resolve([]) }) }) }
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: { decryptSubscriptions: (subscriptions: IServerSubscription[]) => Promise.resolve(subscriptions) }
}));

jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ server: { version: '7.0.0' } }) }
}));

describe('merge', () => {
	it('clears the stored category when the subscription no longer has one', () => {
		const storedSubscription = { category: 'work' };
		const subscription = { _id: 'sub-1', rid: 'room-1', name: 'general' } as IServerSubscription;

		Object.assign(storedSubscription, merge(subscription));

		expect(storedSubscription.category).toBeUndefined();
	});
});

describe('mergeSubscriptionsRooms', () => {
	it('matches out-of-order rooms by ID and keeps subscriptions without a matching room', async () => {
		const subscriptions = [
			{ _id: 'sub-1', rid: 'room-1', name: 'general' },
			{ _id: 'sub-2', rid: 'room-2', name: 'support', avatarETag: 'stored-avatar' },
			{ _id: 'sub-3', rid: 'room-3', name: 'random' }
		] as RoomSync[0]['update'];
		const rooms = [
			{ _id: 'room-3', avatarETag: 'random-avatar' },
			{ _id: 'room-1', avatarETag: 'general-avatar' }
		] as RoomSync[1]['update'];

		const mergedSubscriptions = await mergeSubscriptionsRooms(
			{ update: subscriptions, remove: [], success: true },
			{ update: rooms, remove: [], success: true }
		);

		expect(mergedSubscriptions.map(({ _id, avatarETag }) => ({ _id, avatarETag }))).toEqual([
			{ _id: 'sub-1', avatarETag: 'general-avatar' },
			{ _id: 'sub-2', avatarETag: 'stored-avatar' },
			{ _id: 'sub-3', avatarETag: 'random-avatar' }
		]);
	});

	it('matches each duplicate room once in update order', async () => {
		const subscriptions = [
			{ _id: 'sub-1', rid: 'room-1', name: 'general' },
			{ _id: 'sub-2', rid: 'room-1', name: 'general' },
			{ _id: 'sub-3', rid: 'room-1', name: 'general' }
		] as RoomSync[0]['update'];
		const rooms = [
			{ _id: 'room-1', avatarETag: 'first-avatar' },
			{ _id: 'room-1', avatarETag: 'second-avatar' }
		] as RoomSync[1]['update'];

		const mergedSubscriptions = await mergeSubscriptionsRooms(
			{ update: subscriptions, remove: [], success: true },
			{ update: rooms, remove: [], success: true }
		);

		expect(mergedSubscriptions.map(({ _id, avatarETag }) => ({ _id, avatarETag }))).toEqual([
			{ _id: 'sub-1', avatarETag: 'first-avatar' },
			{ _id: 'sub-2', avatarETag: 'second-avatar' },
			{ _id: 'sub-3', avatarETag: undefined }
		]);
	});
});
