import { AppState } from 'react-native';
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
import subscribeRooms, { roomsSubscription } from '../rooms';

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		host: 'https://first.workspace',
		post: jest.fn(() => Promise.resolve({})),
		subscribeRoom: jest.fn(() => Promise.resolve([])),
		subscribeNotifyUser: jest.fn(() => Promise.resolve([])),
		onStreamData: jest.fn(() => Promise.resolve({ stop: jest.fn() }))
	}
}));

jest.mock('~/lib/store/auxStore', () => ({
	store: {
		getState: () => ({
			server: { version: '8.0.0' },
			login: { user: {} },
			settings: { E2E_Enable: true },
			encryption: { enabled: false },
			room: {}
		}),
		dispatch: jest.fn()
	}
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: {
		decryptMessage: jest.fn(message => Promise.resolve(message)),
		decryptPendingSubscriptions: jest.fn(),
		decryptPendingMessages: jest.fn(),
		getRoomInstance: jest.fn()
	}
}));

jest.mock('../../loadMissedMessages', () => ({ loadMissedMessages: jest.fn(() => Promise.resolve()) }));

const OPEN_ROOM = 'open-room';
const OTHER_ROOM = 'other-room';
const FIRST_MESSAGE_TIME = 1700000000000;
const READ_DEBOUNCE = 300;
const READ_INTERVAL = 10000;
const SUBSCRIPTION_BATCH_WINDOW = 500;
const ONE_MINUTE = 60000;

let openDatabase: Database;
let room: RoomSubscription;

const createDatabase = () =>
	new Database({
		adapter: new LokiJSAdapter({
			schema: appSchema,
			useWebWorker: false,
			useIncrementalIndexedDB: false,
			extraLokiOptions: { autosave: false }
		}),
		modelClasses: [Subscription, Message, Thread, ThreadMessage, CustomEmoji, User, Role, Setting]
	});

const seed = (table: string, rows: { id: string; [column: string]: unknown }[], target = openDatabase) => {
	const collection = target.get(table);
	return target.write(() =>
		target.batch(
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

const passDebounce = () => jest.advanceTimersByTimeAsync(READ_DEBOUNCE + 100);

const settleRead = () => jest.advanceTimersByTimeAsync(READ_DEBOUNCE + READ_INTERVAL + 100);

const receiveAndSettle = async (fields: Record<string, unknown>) => {
	await receiveMessage(fields);
	await settleRead();
};

const receivePastDebounce = async (fields: Record<string, unknown>) => {
	await receiveMessage(fields);
	await passDebounce();
};

const leaveReadWaiting = async () => {
	await receivePastDebounce({ _id: 'read-at-once' });
	await receivePastDebounce({ _id: 'read-waiting' });
	expect(readPosts()).toHaveLength(1);
};

const findSubscription = (source = openDatabase, rid = OPEN_ROOM) => source.get<Subscription>('subscriptions').find(rid);

const unreadFields = async (source = openDatabase, rid = OPEN_ROOM) => {
	const { alert, unread, userMentions, groupMentions } = await findSubscription(source, rid);
	return { alert, unread, userMentions, groupMentions };
};

const markUnread = async () => {
	const subscription = await findSubscription();
	await openDatabase.write(() =>
		subscription.update(fields => {
			Object.assign(fields, { alert: true, unread: 2, userMentions: 1, groupMentions: 1 });
		})
	);
};

const READ_FIELDS = { alert: false, unread: 0, userMentions: 0, groupMentions: 0 };
const UNREAD_FIELDS = { alert: true, unread: 2, userMentions: 1, groupMentions: 1 };

const receiveUnreadUpdate = async (rid = OPEN_ROOM) => {
	await emitStream('stream-notify-user', {
		msg: 'changed',
		fields: {
			eventName: 'reader/subscriptions-changed',
			args: ['updated', { _id: 'subscription', rid, t: 'c', name: rid, open: true, ...UNREAD_FIELDS }]
		}
	});
	await jest.advanceTimersByTimeAsync(SUBSCRIPTION_BATCH_WINDOW + 100);
};

const encryptOpenRoom = async () => {
	const subscription = await findSubscription();
	await openDatabase.write(() =>
		subscription.update(fields => {
			fields.encrypted = true;
		})
	);
};

const switchWorkspace = async () => {
	const otherDatabase = createDatabase();
	await seed('subscriptions', [{ id: OPEN_ROOM, rid: OPEN_ROOM, t: 'c', open: true, alert: true, unread: 5 }], otherDatabase);
	jest.replaceProperty(database, 'active', otherDatabase as never);
	jest.replaceProperty(sdk, 'host', 'https://second.workspace');
	return otherDatabase;
};

const goToBackground = () =>
	jest.mocked(AppState.addEventListener).mock.calls.forEach(([event, listener]) => event === 'change' && listener('background'));

describe('RoomSubscription marks the open room as read', () => {
	beforeEach(async () => {
		openDatabase = createDatabase();
		jest.replaceProperty(database, 'active', openDatabase as never);
		await seed('subscriptions', [
			{ id: OPEN_ROOM, rid: OPEN_ROOM, t: 'c', open: true },
			{ id: OTHER_ROOM, rid: OTHER_ROOM, t: 'c', open: true }
		]);
		jest.clearAllMocks();
		jest.useFakeTimers();
		room = new RoomSubscription(OPEN_ROOM);
		await room.subscribe();
		subscribeRooms();
	});

	afterEach(async () => {
		roomsSubscription?.stop();
		await room.unsubscribe();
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

	it('sends at most 7 reads for 12 messages in a minute', async () => {
		for (let index = 0; index < 12; index += 1) {
			await receiveMessage({ _id: `message-${index}` });
			await jest.advanceTimersByTimeAsync(ONE_MINUTE / 12);
		}

		expect(readPosts().length).toBeLessThanOrEqual(7);
		expect(readPosts().length).toBeGreaterThan(1);
	});

	it('reads a single message right after the debounce', async () => {
		await receivePastDebounce({});

		expect(readPosts()).toHaveLength(1);
	});

	it('sends the waiting read exactly once when the user leaves', async () => {
		await leaveReadWaiting();

		await room.unsubscribe();
		await jest.advanceTimersByTimeAsync(0);
		expect(readPosts()).toHaveLength(2);

		goToBackground();
		await settleRead();
		expect(readPosts()).toHaveLength(2);
	});

	it('sends the waiting read at once when the app goes to the background', async () => {
		await leaveReadWaiting();

		goToBackground();
		await jest.advanceTimersByTimeAsync(0);
		expect(readPosts()).toHaveLength(2);

		await settleRead();
		expect(readPosts()).toHaveLength(2);
	});

	it.each([
		['leaves the room', () => room.unsubscribe()],
		['keeps the room mounted', () => Promise.resolve()]
	])('sends and clears nothing on the new workspace when the user switches and %s', async (_title, finishSwitch) => {
		await leaveReadWaiting();
		await receiveMessage({ _id: 'in-debounce' });

		const otherDatabase = await switchWorkspace();
		await finishSwitch();
		await settleRead();

		expect(readPosts()).toHaveLength(1);
		expect(await unreadFields(otherDatabase)).toMatchObject({ alert: true, unread: 5 });
	});

	it('clears the local unread fields while a read is waiting', async () => {
		await receivePastDebounce({ _id: 'read-at-once' });
		await markUnread();

		await receivePastDebounce({ _id: 'read-waiting' });

		expect(readPosts()).toHaveLength(1);
		expect(await unreadFields()).toEqual(READ_FIELDS);
	});

	it('clears the local unread fields when the read is refused', async () => {
		jest.mocked(sdk.post).mockRejectedValueOnce({ status: 429 });
		await markUnread();

		await receivePastDebounce({});

		expect(readPosts()).toHaveLength(1);
		expect(await unreadFields()).toEqual(READ_FIELDS);
	});

	it('neither reads nor clears an encrypted room the user cannot decrypt', async () => {
		await encryptOpenRoom();
		await markUnread();

		await receiveAndSettle({});

		expect(readPosts()).toHaveLength(0);
		expect(await unreadFields()).toEqual(UNREAD_FIELDS);
	});

	it('does not read a message that arrives as the user leaves', async () => {
		await markUnread();
		await receiveMessage({});

		await room.unsubscribe();
		await settleRead();

		expect(readPosts()).toHaveLength(0);
		expect(await unreadFields()).toEqual(UNREAD_FIELDS);
	});

	it('keeps the room read when the server marks it unread while a read is waiting', async () => {
		await leaveReadWaiting();

		await receiveUnreadUpdate();

		expect(readPosts()).toHaveLength(1);
		expect(await unreadFields()).toEqual(READ_FIELDS);
	});

	it('keeps another room unread while the read of the open room is waiting', async () => {
		await leaveReadWaiting();

		await receiveUnreadUpdate(OTHER_ROOM);

		expect(await unreadFields(openDatabase, OTHER_ROOM)).toEqual(UNREAD_FIELDS);
	});

	it('shows the room unread again when the server still counts it as unread after refusing the read', async () => {
		jest.mocked(sdk.post).mockRejectedValueOnce({ status: 429 });
		await receivePastDebounce({});

		await receiveUnreadUpdate();

		expect(await unreadFields()).toEqual(UNREAD_FIELDS);
	});

	it('shows the room unread when the server marks it unread after the user left', async () => {
		await leaveReadWaiting();
		await room.unsubscribe();

		await receiveUnreadUpdate();

		expect(await unreadFields()).toEqual(UNREAD_FIELDS);
	});

	it('leaves the room unread on both workspaces when an update of the previous one is stored after a switch', async () => {
		await leaveReadWaiting();
		const otherDatabase = await switchWorkspace();

		await markUnread();
		await passDebounce();

		expect(await unreadFields()).toEqual(UNREAD_FIELDS);
		expect(await unreadFields(otherDatabase)).toMatchObject({ alert: true, unread: 5 });
	});

	it('keeps an encrypted room the user cannot decrypt unread while a read is waiting', async () => {
		await leaveReadWaiting();
		await encryptOpenRoom();

		await markUnread();
		await passDebounce();

		expect(await unreadFields()).toEqual(UNREAD_FIELDS);
	});
});
