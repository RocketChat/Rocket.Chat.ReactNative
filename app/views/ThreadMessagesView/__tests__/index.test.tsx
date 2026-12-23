import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { act, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { createStore } from 'redux';

import { themes } from '~/lib/constants/colors';
import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { getThreadsList } from '~/lib/services/restApi';
import ThreadMessagesView from '..';

jest.mock('react-native-safe-area-context', () => {
	const { createElement } = jest.requireActual('react');
	const insets = { top: 0, left: 0, right: 0, bottom: 0 };
	return {
		...jest.requireActual('react-native-safe-area-context'),
		SafeAreaView: 'View',
		useSafeAreaInsets: () => insets,
		withSafeAreaInsets: (View: any) => (props: object) => createElement(View, { ...props, insets })
	};
});
jest.mock('../Item', () => () => null);
jest.mock('~/lib/navigation/appNavigation', () => ({ __esModule: true, default: {} }));
jest.mock('~/lib/services/restApi', () => ({ getThreadsList: jest.fn(), getSyncThreadsList: jest.fn() }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

const ROOM_ID = 'room-id';
const THREAD_ID = 'thread-id';

let db: typeof database.active;

const createRecord = (table: 'subscriptions' | 'threads', raw: Record<string, unknown>) =>
	db.write(async () => {
		const collection = db.get(table);
		await collection.create((record: any) => {
			record._raw = sanitizedRaw(raw as any, collection.schema);
		});
	});

const settle = (milliseconds: number) => act(() => jest.advanceTimersByTimeAsync(milliseconds));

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
	await createRecord('subscriptions', { id: ROOM_ID, _id: 'sub-id', name: 'room', t: 'c' });
	await createRecord('threads', { id: THREAD_ID, rid: ROOM_ID, msg: 'stored', ts: 1, _updated_at: 1 });
});

afterEach(() => {
	jest.restoreAllMocks();
	jest.useRealTimers();
});

it('lets another write update a stored thread while the list waits to save it', async () => {
	(getThreadsList as jest.Mock).mockResolvedValue({
		success: true,
		count: 1,
		threads: [{ _id: THREAD_ID, rid: ROOM_ID, msg: 'from the list', ts: 1, tlm: new Date(), _updatedAt: new Date() }]
	});
	let continueOtherWrite: () => void = () => undefined;
	const otherWrite = db.write(async () => {
		await new Promise<void>(resolve => {
			continueOtherWrite = resolve;
		});
		const thread = await db.get('threads').find(THREAD_ID);
		await thread.update(t => {
			t.tcount = 7;
		});
	});
	render(
		<Provider store={createStore(() => ({ login: { user: {} }, server: {}, settings: {}, app: { isMasterDetail: false } }))}>
			<ThreadMessagesView
				navigation={{ setOptions: jest.fn() } as any}
				route={{ params: { rid: ROOM_ID } } as any}
				theme='light'
				colors={themes.light}
				insets={{ top: 0, left: 0, right: 0, bottom: 0 }}
			/>
		</Provider>
	);
	await settle(50);
	await settle(500);
	expect(getThreadsList).toHaveBeenCalled();

	continueOtherWrite();
	await otherWrite;
	await settle(50);

	const thread = await db.get('threads').find(THREAD_ID);
	expect(thread.tcount).toBe(7);
	expect(thread.msg).toBe('from the list');
});
