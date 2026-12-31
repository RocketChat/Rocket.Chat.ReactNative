import { Q } from '@nozbe/watermelondb';
import { runSaga, stdChannel } from 'redux-saga';

import { ROOMS } from '~/actions/actionsTypes';
import { roomsRefresh, roomsRequest, roomsSuccess } from '~/actions/rooms';
import { getRooms } from '~/lib/methods/getRooms';
import mergeSubscriptionsRooms from '~/lib/methods/helpers/mergeSubscriptionsRooms';
import { type ISubscription } from '~/definitions/ISubscription';
import { subscribeRooms } from '~/lib/methods/subscribeRooms';
import sdk from '~/lib/services/sdk';
import rooms from '../rooms';

type RoomSync = Awaited<ReturnType<typeof getRooms>>;

const mockBatch = jest.fn();
const mockRecords = new Map<string, ReturnType<typeof makeCollection>>();

jest.mock('~/lib/database', () => ({
	active: {
		localStorage: { get: () => true, remove: jest.fn() },
		get: (name: string) => mockRecords.get(name),
		write: (write: () => Promise<void>) => write(),
		batch: (...args: unknown[]) => mockBatch(...args)
	},
	servers: { get: () => ({ find: () => ({ update: jest.fn() }) }), write: (write: () => Promise<void>) => write() }
}));

jest.mock('~/lib/services/sdk', () => ({ __esModule: true, default: { currentLogin: { userId: 'user' } } }));
jest.mock('~/lib/methods/getRooms', () => ({ getRooms: jest.fn() }));
jest.mock('~/lib/methods/subscribeRooms', () => ({ subscribeRooms: jest.fn() }));
jest.mock('~/lib/methods/helpers/mergeSubscriptionsRooms', () => jest.fn());
jest.mock('~/lib/methods/helpers/buildMessage', () => (message: unknown) => message);
jest.mock('~/lib/methods/helpers/log', () => jest.fn());
jest.mock('~/lib/database/utils', () => ({ FULL_ROOMS_SYNC_KEY: 'full-sync' }));

function makeCollection(records: object[]) {
	return {
		query: jest.fn(() => ({ fetch: () => records })),
		prepareCreate: (populate: (record: object) => void) => {
			const record = { subscription: {} };
			populate(record);
			return record;
		},
		schema: { columns: {}, columnArray: [] }
	};
}

it('refreshes Subscriptions and last Messages using the first update and skips the open Room’s last Message', async () => {
	const incomingSubscriptions = [
		{ _id: 'sub-existing', rid: 'room-existing', name: 'first', lastMessage: { _id: 'old', rid: 'room-existing', msg: 'first' } },
		{ _id: 'sub-existing', rid: 'room-existing', name: 'later', lastMessage: { _id: 'old', rid: 'room-existing', msg: 'later' } },
		{ _id: 'sub-added', rid: 'room-added', lastMessage: { _id: 'new', rid: 'room-added', msg: 'new' } },
		{ _id: 'sub-open', rid: 'room-open', lastMessage: { _id: 'open', rid: 'room-open', msg: 'open' } }
	] as ISubscription[];
	jest.mocked(mergeSubscriptionsRooms).mockResolvedValue(incomingSubscriptions);
	jest.mocked(getRooms).mockResolvedValue([
		{
			update: [],
			remove: [{ _id: 'sub-deleted', _updatedAt: '2026-12-15T01:00:00.000Z' } as RoomSync[0]['remove'][number]],
			success: true
		},
		{ update: [], remove: [], success: true }
	] as RoomSync);

	const storedSubscription = {
		_id: 'sub-existing',
		prepareUpdate: (update: () => void) => {
			update();
			return storedSubscription;
		}
	};
	const deletion = { _id: 'sub-deleted' };
	mockRecords.set(
		'subscriptions',
		makeCollection([storedSubscription, { ...deletion, prepareDestroyPermanently: () => deletion }])
	);
	const storedMessage = {
		id: 'old',
		prepareUpdate: (update: () => void) => {
			update();
			return storedMessage;
		}
	};
	const messages = makeCollection([storedMessage]);
	mockRecords.set('messages', messages);

	const channel = stdChannel();
	const actions: { type: string }[] = [];
	const task = runSaga(
		{
			channel,
			getState: () => ({ login: { isAuthenticated: true }, room: { subscribedRoom: 'room-open' }, server: {} }),
			dispatch: (action: { type: string }) => {
				actions.push(action);
				channel.put(action);
				if (action.type === ROOMS.SUCCESS || action.type === ROOMS.FAILURE) {
					channel.close();
				}
			}
		},
		rooms
	);
	channel.put(roomsRequest({ allData: true }));
	await task.toPromise();

	expect(actions).toEqual([roomsRefresh(), roomsSuccess()]);
	expect(messages.query).toHaveBeenCalledWith(Q.where('id', Q.oneOf(['old', 'old', 'new'])));
	expect(mockBatch).toHaveBeenCalledWith([
		expect.objectContaining({ _id: 'sub-added' }),
		expect.objectContaining({ _id: 'sub-open' }),
		expect.objectContaining({ _id: 'sub-existing', name: 'first' }),
		deletion,
		expect.objectContaining({ _id: 'new', subscription: { id: 'room-added' } }),
		expect.objectContaining({ id: 'old', msg: 'first' })
	]);
});

it('waits for the login of a newly selected workspace before it syncs', async () => {
	jest.clearAllMocks();
	(sdk as { currentLogin: object | null }).currentLogin = null;
	const channel = stdChannel();
	const task = runSaga(
		{
			channel,
			getState: () => ({ login: { isAuthenticated: true }, room: {}, server: {} }),
			dispatch: () => {}
		},
		rooms
	);

	channel.put(roomsRequest({ allData: true }));
	await Promise.resolve();
	expect(subscribeRooms).not.toHaveBeenCalled();

	(sdk as { currentLogin: object | null }).currentLogin = { userId: 'user' };
	channel.put(roomsRequest());
	await Promise.resolve();
	expect(subscribeRooms).toHaveBeenCalledTimes(1);
	task.cancel();
});
