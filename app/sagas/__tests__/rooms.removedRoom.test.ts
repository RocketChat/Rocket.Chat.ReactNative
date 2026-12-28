import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { applyMiddleware, combineReducers, createStore, type Store } from 'redux';
import createSagaMiddleware, { type Task } from 'redux-saga';

import { roomsRequest } from '~/actions/rooms';
import { type IDDPMessage } from '~/definitions/IDDPMessage';
import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { getRooms } from '~/lib/methods/getRooms';
import mergeSubscriptionsRooms from '~/lib/methods/helpers/mergeSubscriptionsRooms';
import subscribeRooms from '~/lib/methods/subscriptions/rooms';
import sdk from '~/lib/services/sdk';
import { initStore } from '~/lib/store/auxStore';
import roomsSaga from '../rooms';

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		host: 'https://first.workspace',
		subscribeNotifyUser: jest.fn(() => Promise.resolve([])),
		onStreamData: jest.fn(() => Promise.resolve({ stop: jest.fn() }))
	}
}));
jest.mock('~/lib/encryption', () => ({ Encryption: { stopRoom: jest.fn() } }));
jest.mock('~/lib/methods/getRooms', () => ({ getRooms: jest.fn() }));
jest.mock('~/lib/methods/subscribeRooms', () => ({ subscribeRooms: jest.fn() }));
jest.mock('~/lib/methods/helpers/mergeSubscriptionsRooms', () => ({ __esModule: true, default: jest.fn(), merge: jest.fn() }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

let db: typeof database.active;
let store: Store;
let task: Task;

const settle = (milliseconds: number) => jest.advanceTimersByTimeAsync(milliseconds);

const createRecord = (table: 'subscriptions' | 'messages', raw: Record<string, unknown>) =>
	db.write(async () => {
		const collection = db.get(table);
		await collection.create((record: any) => {
			record._raw = sanitizedRaw(raw as any, collection.schema);
		});
	});

const syncRooms = (name: string, ...roomIds: string[]) => {
	(getRooms as jest.Mock).mockResolvedValue([{ remove: [] }, {}]);
	(mergeSubscriptionsRooms as unknown as jest.Mock).mockResolvedValue(
		roomIds.map(rid => ({
			_id: `sub-${rid}`,
			rid,
			name,
			lastMessage: { _id: `last-${rid}`, rid, msg: 'last', ts: new Date(), u: { _id: 'other' } }
		}))
	);
	store.dispatch(roomsRequest({ allData: true }));
};

const removeRoom = (rid: string) => {
	const [, receive] = (sdk.onStreamData as jest.Mock).mock.calls.find(([event]) => event === 'stream-notify-user');
	receive({
		msg: 'changed',
		fields: { eventName: 'user-id/subscriptions-changed', args: ['removed', { rid }] }
	} as unknown as IDDPMessage);
};

const storedNames = async () => {
	const subscriptions = await db.get('subscriptions').query().fetch();
	return subscriptions.map(({ id, name }) => [id, name]);
};

beforeEach(async () => {
	jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
	db = new Database({
		adapter: new LokiJSAdapter({
			schema: appSchema,
			useWebWorker: false,
			useIncrementalIndexedDB: false,
			extraLokiOptions: { autosave: false }
		}),
		modelClasses: [Message, ThreadMessage, Thread, Subscription]
	}) as typeof database.active;
	jest.replaceProperty(database, 'active', db);
	jest.spyOn(db.localStorage, 'get').mockResolvedValue(undefined);
	for (const rid of ['kept', 'removed']) {
		await createRecord('subscriptions', { id: rid, _id: `sub-${rid}`, name: 'old name', t: 'c' });
		await createRecord('messages', { id: `last-${rid}`, rid, msg: 'last', ts: 1 });
	}
	const sagaMiddleware = createSagaMiddleware();
	store = createStore(
		combineReducers({
			login: () => ({ isAuthenticated: true, user: { id: 'user-id' } }),
			server: () => ({ server: 'https://first.workspace' }),
			room: () => ({ subscribedRoom: '', removalsInFlight: {} })
		}),
		applyMiddleware(sagaMiddleware)
	);
	initStore(store);
	task = sagaMiddleware.run(roomsSaga);
	subscribeRooms();
	await settle(1);
});

afterEach(() => {
	task.cancel();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

it.each(['before', 'after'])('keeps updating the other Rooms when one is removed right %s a sync starts', async order => {
	let finishOtherWrite: () => void = () => undefined;
	const otherWrite = db.write(
		() =>
			new Promise<void>(resolve => {
				finishOtherWrite = resolve;
			})
	);
	if (order === 'before') {
		removeRoom('removed');
		await settle(20);
	}
	syncRooms('name from the sync', 'kept', 'removed');
	await settle(20);
	if (order === 'after') {
		removeRoom('removed');
		await settle(20);
	}
	finishOtherWrite();
	await otherWrite;
	await settle(200);

	syncRooms('name from the next sync', 'kept');
	await settle(200);

	expect(await storedNames()).toContainEqual(['kept', 'name from the next sync']);
	if (order === 'after') {
		expect(await storedNames()).toEqual([['kept', 'name from the next sync']]);
	}
});
