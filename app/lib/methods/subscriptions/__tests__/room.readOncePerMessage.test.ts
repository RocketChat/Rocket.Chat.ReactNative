import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import database from '~/lib/database';
import CustomEmoji from '~/lib/database/model/CustomEmoji';
import Message from '~/lib/database/model/Message';
import Role from '~/lib/database/model/Role';
import Setting from '~/lib/database/model/Setting';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import User from '~/lib/database/model/User';
import appSchema from '~/lib/database/schema/app';
import { Encryption } from '~/lib/encryption';
import sdk from '~/lib/services/sdk';
import RoomSubscription from '../room';

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		post: jest.fn(() => Promise.resolve({})),
		subscribeRoom: jest.fn(() => Promise.resolve([])),
		onStreamData: jest.fn(() => Promise.resolve({ stop: jest.fn() }))
	}
}));

jest.mock('~/lib/store/auxStore', () => ({
	store: {
		getState: () => ({
			server: { version: '8.0.0' },
			login: { user: {} },
			settings: {},
			encryption: { enabled: false },
			room: {}
		}),
		dispatch: jest.fn()
	}
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: { decryptMessage: jest.fn(message => Promise.resolve(message)) }
}));

jest.mock('../../loadMissedMessages', () => ({ loadMissedMessages: jest.fn(() => Promise.resolve()) }));

const OPEN_ROOM = 'open-room';
const OTHER_ROOM = 'other-room';
const FIRST_MESSAGE_TIME = 1700000000000;
const READ_DEBOUNCE = 300;

let openDatabase: Database;

const seed = (table: string, rows: { id: string; [column: string]: unknown }[]) => {
	const collection = openDatabase.get(table);
	return openDatabase.write(() =>
		openDatabase.batch(
			rows.map(row =>
				collection.prepareCreate(record => {
					record._raw = sanitizedRaw(row, collection.schema);
				})
			)
		)
	);
};

const readPosts = () => jest.mocked(sdk.post).mock.calls;

const emitStream = (stream: string, ddpMessage?: unknown) => {
	const listener = jest.mocked(sdk.onStreamData).mock.calls.find(([name]) => name === stream)?.[1];
	return listener?.(ddpMessage as never);
};

const receiveMessage = (fields: Record<string, unknown>) =>
	emitStream('stream-room-messages', {
		fields: {
			eventName: fields.rid ?? OPEN_ROOM,
			args: [
				{
					_id: 'message',
					rid: OPEN_ROOM,
					msg: 'hello',
					u: { _id: 'sender', username: 'sender' },
					ts: { $date: FIRST_MESSAGE_TIME },
					_updatedAt: { $date: FIRST_MESSAGE_TIME },
					...fields
				}
			]
		}
	});

const settleRead = () => jest.advanceTimersByTimeAsync(READ_DEBOUNCE + 100);

const receiveAndSettle = async (fields: Record<string, unknown>) => {
	await receiveMessage(fields);
	await settleRead();
};

describe('RoomSubscription marks the open room as read', () => {
	beforeEach(async () => {
		const adapter = new LokiJSAdapter({
			schema: appSchema,
			useWebWorker: false,
			useIncrementalIndexedDB: false,
			extraLokiOptions: { autosave: false }
		});
		openDatabase = new Database({
			adapter,
			modelClasses: [Subscription, Message, Thread, ThreadMessage, CustomEmoji, User, Role, Setting]
		});
		jest.replaceProperty(database, 'active', openDatabase as never);
		await seed('subscriptions', [
			{ id: OPEN_ROOM, rid: OPEN_ROOM, t: 'c', open: true },
			{ id: OTHER_ROOM, rid: OTHER_ROOM, t: 'c', open: true }
		]);
		jest.clearAllMocks();
		jest.useFakeTimers();
		await new RoomSubscription(OPEN_ROOM).subscribe();
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it('reads once for a new message and not again when that message gets a preview, a reaction or an edit', async () => {
		await receiveAndSettle({});
		expect(readPosts()).toEqual([['subscriptions.read', { rid: OPEN_ROOM }]]);

		await receiveAndSettle({ urls: [{ url: 'https://rocket.chat', meta: { pageTitle: 'Rocket.Chat' } }] });
		await receiveAndSettle({ reactions: { ':wave:': { usernames: ['reader'] } } });
		await receiveAndSettle({ msg: 'edited', editedAt: { $date: FIRST_MESSAGE_TIME + 1000 } });

		expect(readPosts()).toHaveLength(1);
		expect(await openDatabase.get<Message>('messages').find('message')).toMatchObject({ msg: 'edited' });
	});

	it('reads for a new message that another sync already stored', async () => {
		await seed('messages', [{ id: 'message', rid: OPEN_ROOM, ts: FIRST_MESSAGE_TIME }]);

		await receiveAndSettle({});

		expect(readPosts()).toHaveLength(1);
	});

	it('reads for a new message with an older timestamp than the previous one', async () => {
		await receiveAndSettle({ _id: 'sent-from-a-fast-clock', ts: { $date: FIRST_MESSAGE_TIME + 60000 } });
		await receiveAndSettle({ _id: 'sent-from-a-correct-clock' });

		expect(readPosts()).toHaveLength(2);
	});

	it('neither reads nor stores a message of another room', async () => {
		await receiveAndSettle({ rid: OTHER_ROOM });

		expect(readPosts()).toHaveLength(0);
		expect(await openDatabase.get('messages').query().fetchCount()).toBe(0);
	});

	it('reads after a reconnect even when every message was already received', async () => {
		await receiveAndSettle({});

		await emitStream('connected');
		await settleRead();

		expect(readPosts()).toHaveLength(2);
	});

	it('reads once for a burst of new messages', async () => {
		await receiveMessage({ _id: 'first' });
		await jest.advanceTimersByTimeAsync(READ_DEBOUNCE - 100);
		await receiveMessage({ _id: 'second' });
		await jest.advanceTimersByTimeAsync(READ_DEBOUNCE - 100);
		await receiveMessage({ _id: 'third' });
		await settleRead();

		expect(readPosts()).toHaveLength(1);
	});

	it('reads on the next event of a message that failed to be stored', async () => {
		jest.mocked(Encryption.decryptMessage).mockRejectedValueOnce(new Error('decryption failed'));

		await receiveAndSettle({});
		expect(readPosts()).toHaveLength(0);

		await receiveAndSettle({});
		expect(readPosts()).toHaveLength(1);
	});
});
