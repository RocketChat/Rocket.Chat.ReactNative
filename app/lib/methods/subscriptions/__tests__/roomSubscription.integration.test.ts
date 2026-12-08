jest.unmock('@rocket.chat/sdk');

jest.mock('universal-websocket-client', () =>
	jest.fn().mockImplementation(() => {
		const sdkIntegration = jest.requireActual<typeof SdkIntegration>('~/lib/testUtils/sdkIntegration');
		return new sdkIntegration.MockConnection(mockConnections);
	})
);

jest.mock('~/lib/encryption', () => ({
	Encryption: { decryptMessage: jest.fn(async (message: unknown) => message) }
}));

jest.mock('~/lib/methods/helpers/buildMessage', () => ({
	__esModule: true,
	default: jest.fn((message: unknown) => message)
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/lib/services/twoFactor/twoFactor', () => ({
	twoFactor: jest.fn()
}));

jest.mock('~/lib/methods/subscribeRooms', () => ({
	subscribeRooms: jest.fn(),
	unsubscribeRooms: jest.fn()
}));

jest.mock('~/lib/database/services/Message', () => ({
	getMessageById: jest.fn()
}));

jest.mock('~/lib/database/services/Subscription', () => ({
	getSubscriptionByRoomId: jest.fn()
}));

jest.mock('~/lib/database/services/Thread', () => ({
	getThreadById: jest.fn()
}));

jest.mock('~/lib/database/services/ThreadMessage', () => ({
	getThreadMessageById: jest.fn()
}));

jest.mock('~/lib/methods/readMessages', () => ({
	readMessages: jest.fn()
}));

jest.mock('~/lib/methods/loadMissedMessages', () => ({
	loadMissedMessages: jest.fn()
}));

jest.mock('~/lib/methods/helpers/markMessagesRead', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: {
			get: jest.fn(),
			write: jest.fn(),
			batch: jest.fn()
		}
	}
}));

import RoomSubscription from '../room';
import sdk from '~/lib/services/sdk';
import { initStore } from '~/lib/store/auxStore';
import { getMessageById } from '~/lib/database/services/Message';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import buildMessage from '~/lib/methods/helpers/buildMessage';
import { loadMissedMessages } from '~/lib/methods/loadMissedMessages';
import { readMessages } from '~/lib/methods/readMessages';
import { subscribeRoom, unsubscribeRoom } from '~/actions/room';
import { USERS_TYPING } from '~/actions/actionsTypes';
import { addUserTyping, clearUserTyping, removeUserTyping } from '~/actions/usersTyping';
import { loadMissedMessages } from '~/lib/methods/loadMissedMessages';
import { emitter } from '~/lib/methods/helpers/emitter';
import {
	flushMicrotasksAndTimers,
	framesOn,
	makeCollection as makeBaseCollection,
	makeReduxStore,
	receiveFrame,
	stopAnsweringFrames
} from '~/lib/testUtils/sdkIntegration';
import type { IMockCollection, MockConnection } from '~/lib/testUtils/sdkIntegration';
import type * as SdkIntegration from '~/lib/testUtils/sdkIntegration';

const database = require('~/lib/database').default as {
	active: { get: jest.Mock; write: jest.Mock; batch: jest.Mock };
};

const mockConnections: MockConnection[] = [];

function makeCollection(name: string): IMockCollection {
	const collection = makeBaseCollection(name);
	collection.prepareCreate.mockImplementation((fn: (record: Record<string, unknown>) => void) => {
		const record = { _raw: { id: '' }, subscription: { id: '' } };
		fn(record);
		return record;
	});
	collection.schema = { columnArray: [] };
	return collection;
}

const MESSAGE = {
	_id: 'msg-1',
	rid: 'room-rid',
	msg: 'hello',
	u: { _id: 'user-id', username: 'the-user' },
	ts: { $date: 1700000000000 }
};

function deferred<T>() {
	let resolve: (value: T) => void = () => {};
	const promise = new Promise<T>(settle => {
		resolve = settle;
	});
	return { promise, resolve };
}

let redux: ReturnType<typeof makeReduxStore>;
let collections: Record<string, ReturnType<typeof makeCollection>>;

beforeEach(() => {
	jest.clearAllMocks();
	jest.useFakeTimers();
	mockConnections.length = 0;
	collections = {};
	redux = makeReduxStore();
	initStore(redux.store);
	database.active.get.mockReset().mockImplementation((name: string) => (collections[name] ??= makeCollection(name)));
	database.active.write.mockReset().mockImplementation((fn: () => unknown) => fn());
	database.active.batch.mockReset().mockImplementation((...records: unknown[]) => Promise.resolve(records));
	(getMessageById as jest.Mock).mockResolvedValue(null);
	(getSubscriptionByRoomId as jest.Mock).mockResolvedValue(null);
});

afterEach(() => {
	jest.useRealTimers();
});

async function connectDriver() {
	sdk.initialize('https://example.com');
	const connectPromise = sdk.connect();
	await flushMicrotasksAndTimers();
	mockConnections[0].onopen();
	await flushMicrotasksAndTimers();
	await connectPromise;
}

async function subscribeToRoom(rid: string) {
	const room = new RoomSubscription(rid);
	const subscribing = room.subscribe();
	await flushMicrotasksAndTimers();
	await subscribing;
	await flushMicrotasksAndTimers();
	return room;
}

describe('RoomSubscription over the real SDK', () => {
	it('subscribes to the room streams and registers the store subscription', async () => {
		await connectDriver();

		await subscribeToRoom('room-rid');

		expect(framesOn(mockConnections[0], 'sub')).toHaveLength(6);
		expect(redux.store.dispatch).toHaveBeenCalledWith(subscribeRoom('room-rid'));
	});

	it('routes a stream-room-messages frame into a written message', async () => {
		await connectDriver();
		await subscribeToRoom('room-rid');

		receiveFrame(mockConnections[0], {
			msg: 'changed',
			collection: 'stream-room-messages',
			fields: { eventName: 'room-rid', args: [MESSAGE] }
		});
		await flushMicrotasksAndTimers();

		expect(buildMessage).toHaveBeenCalledTimes(1);
		expect(getMessageById).toHaveBeenCalledWith('msg-1');
		expect(database.active.write).toHaveBeenCalled();
		const record = database.active.batch.mock.calls[0][0];
		expect(record).toMatchObject({ _id: 'msg-1', rid: 'room-rid', msg: 'hello' });
	});

	it('forwards a videoconf frame for this room to the emitter', async () => {
		await connectDriver();
		await subscribeToRoom('room-rid');
		const onUpdate = jest.fn();
		emitter.on('videoConfUpdated', onUpdate);

		receiveFrame(mockConnections[0], {
			msg: 'changed',
			collection: 'stream-notify-room',
			fields: { eventName: 'other-rid/videoconf', args: ['call-0'] }
		});
		receiveFrame(mockConnections[0], {
			msg: 'changed',
			collection: 'stream-notify-room',
			fields: { eventName: 'room-rid/videoconf', args: ['call-1'] }
		});
		await flushMicrotasksAndTimers();
		emitter.off('videoConfUpdated', onUpdate);

		expect(onUpdate.mock.calls).toEqual([['call-1']]);
	});

	it('announces the room on reconnect so its call cards can refresh', async () => {
		await connectDriver();
		await subscribeToRoom('room-rid');
		const onReconnected = jest.fn();
		emitter.on('roomReconnected', onReconnected);

		receiveFrame(mockConnections[0], { msg: 'connected', session: 'session-id' });
		await flushMicrotasksAndTimers();
		emitter.off('roomReconnected', onReconnected);

		expect(onReconnected.mock.calls).toEqual([['room-rid']]);
	});

	it('does not announce a room unsubscribed while its missed messages were loading', async () => {
		await connectDriver();
		const room = await subscribeToRoom('room-rid');
		let finishLoading!: () => void;
		(loadMissedMessages as jest.Mock).mockReturnValueOnce(
			new Promise<void>(resolve => {
				finishLoading = resolve;
			})
		);
		const onReconnected = jest.fn();
		emitter.on('roomReconnected', onReconnected);

		receiveFrame(mockConnections[0], { msg: 'connected', session: 'session-id' });
		await flushMicrotasksAndTimers();
		await room.unsubscribe();
		finishLoading();
		await flushMicrotasksAndTimers();
		emitter.off('roomReconnected', onReconnected);

		expect(loadMissedMessages).toHaveBeenCalledWith({ rid: 'room-rid' });
		expect(onReconnected).not.toHaveBeenCalled();
	});

	describe('typing', () => {
		const notifyRoom = async (event: string, args: unknown[]) => {
			receiveFrame(mockConnections[0], {
				msg: 'changed',
				collection: 'stream-notify-room',
				fields: { eventName: `room-rid/${event}`, args }
			});
			await flushMicrotasksAndTimers();
		};
		const typingActions = () =>
			redux.store.dispatch.mock.calls
				.map(([action]) => action)
				.filter(({ type }) => type === USERS_TYPING.ADD || type === USERS_TYPING.REMOVE);

		beforeEach(async () => {
			redux.state.login.user = { username: 'me', name: 'Me Myself' };
			redux.state.room.subscribedRoom = 'room-rid';
			await connectDriver();
			await subscribeToRoom('room-rid');
		});

		it('adds a user who starts typing and removes them when they stop', async () => {
			await notifyRoom('typing', ['bob', true]);
			await notifyRoom('typing', ['bob', false]);

			expect(typingActions()).toEqual([addUserTyping('bob'), removeUserTyping('bob')]);
		});

		it('ignores typing when the room is not the open room', async () => {
			redux.state.room.subscribedRoom = 'other-rid';

			await notifyRoom('typing', ['bob', true]);
			await notifyRoom('user-activity', ['bob', ['user-typing']]);

			expect(typingActions()).toEqual([]);
		});

		it('ignores the own user by username', async () => {
			await notifyRoom('typing', ['me', true]);
			await notifyRoom('typing', ['Me Myself', true]);

			expect(typingActions()).toEqual([addUserTyping('Me Myself')]);
		});

		it('ignores the own user by name when UI_Use_Real_Name is on', async () => {
			redux.state.settings.UI_Use_Real_Name = true;

			await notifyRoom('typing', ['Me Myself', true]);
			await notifyRoom('typing', ['me', true]);

			expect(typingActions()).toEqual([addUserTyping('me')]);
		});

		it('adds a user whose activities include typing', async () => {
			await notifyRoom('user-activity', ['bob', ['user-recording', 'user-typing']]);

			expect(typingActions()).toEqual([addUserTyping('bob')]);
		});

		it('does not add a user whose activities do not include typing', async () => {
			await notifyRoom('user-activity', ['bob', ['user-recording']]);

			expect(typingActions()).toEqual([]);
		});

		it.each([[[]], [undefined]])('removes a user whose activities are %j', async activities => {
			await notifyRoom('user-activity', ['bob', activities]);

			expect(typingActions()).toEqual([removeUserTyping('bob')]);
		});
	});

	it('stops its listeners and unsubscribes all six subscriptions', async () => {
		await connectDriver();
		const room = await subscribeToRoom('room-rid');

		await room.unsubscribe();
		await flushMicrotasksAndTimers();

		expect(framesOn(mockConnections[0], 'unsub')).toHaveLength(6);
		expect(redux.store.dispatch).toHaveBeenCalledWith(unsubscribeRoom('room-rid'));
		expect(redux.store.dispatch).toHaveBeenCalledWith(clearUserTyping());

		receiveFrame(mockConnections[0], {
			msg: 'changed',
			collection: 'stream-room-messages',
			fields: { eventName: 'room-rid', args: [MESSAGE] }
		});
		await flushMicrotasksAndTimers();

		expect(buildMessage).not.toHaveBeenCalled();
	});

	it('does not mark the Room read when the user leaves while a streamed Message is written', async () => {
		const lookup = deferred<null>();
		(getMessageById as jest.Mock).mockImplementationOnce(() => lookup.promise);
		await connectDriver();
		const room = await subscribeToRoom('room-rid');
		(readMessages as jest.Mock).mockClear();

		receiveFrame(mockConnections[0], {
			msg: 'changed',
			collection: 'stream-room-messages',
			fields: { eventName: 'room-rid', args: [MESSAGE] }
		});
		await flushMicrotasksAndTimers();
		await room.unsubscribe();
		lookup.resolve(null);
		await flushMicrotasksAndTimers();
		jest.advanceTimersByTime(1000);

		expect(database.active.batch).toHaveBeenCalled();
		expect(readMessages).not.toHaveBeenCalled();
	});

	describe('while the stream subscription starts', () => {
		function answerSubscriptions(connection: MockConnection) {
			framesOn(connection, 'sub').forEach(frame => receiveFrame(connection, { msg: 'ready', subs: [frame.id] }));
		}

		async function subscribeWithoutAnswers(rid: string) {
			await connectDriver();
			stopAnsweringFrames(mockConnections[0], 'sub');
			const room = new RoomSubscription(rid);
			const subscribing = room.subscribe();
			await flushMicrotasksAndTimers();
			return { room, subscribing };
		}

		it('loads the Messages sent before the stream became ready', async () => {
			const { subscribing } = await subscribeWithoutAnswers('room-rid');
			expect(loadMissedMessages).not.toHaveBeenCalled();

			answerSubscriptions(mockConnections[0]);
			await flushMicrotasksAndTimers();
			await subscribing;

			expect(loadMissedMessages).toHaveBeenCalledTimes(1);
			expect(loadMissedMessages).toHaveBeenCalledWith(expect.objectContaining({ rid: 'room-rid' }));
		});

		it('loads nothing when the user leaves the Room before the stream is ready', async () => {
			const { room, subscribing } = await subscribeWithoutAnswers('room-rid');

			const leaving = room.unsubscribe();
			answerSubscriptions(mockConnections[0]);
			await flushMicrotasksAndTimers();
			await Promise.all([leaving, subscribing]);

			expect(loadMissedMessages).not.toHaveBeenCalled();
		});

		it('tells the catch-up when the user leaves the Room', async () => {
			const { room, subscribing } = await subscribeWithoutAnswers('room-rid');
			answerSubscriptions(mockConnections[0]);
			await flushMicrotasksAndTimers();
			await subscribing;
			const { signal } = (loadMissedMessages as jest.Mock).mock.calls[0][0] as { signal: AbortSignal };
			expect(signal.aborted).toBe(false);

			await room.unsubscribe();

			expect(signal.aborted).toBe(true);
		});

		it('does not mark the Room read when the user leaves while the catch-up loads', async () => {
			const loading = deferred<void>();
			(loadMissedMessages as jest.Mock).mockImplementationOnce(() => loading.promise);
			const { room, subscribing } = await subscribeWithoutAnswers('room-rid');
			answerSubscriptions(mockConnections[0]);
			await flushMicrotasksAndTimers();
			expect(loadMissedMessages).toHaveBeenCalledTimes(1);

			await room.unsubscribe();
			loading.resolve();
			await subscribing;
			jest.advanceTimersByTime(1000);

			expect(readMessages).not.toHaveBeenCalled();
		});

		it('loads nothing when the user leaves while the catch-up reads the Subscription', async () => {
			const lookup = deferred<null>();
			(getSubscriptionByRoomId as jest.Mock).mockImplementationOnce(() => lookup.promise);
			const { room, subscribing } = await subscribeWithoutAnswers('room-rid');
			answerSubscriptions(mockConnections[0]);
			await flushMicrotasksAndTimers();

			await room.unsubscribe();
			lookup.resolve(null);
			await subscribing;

			expect(loadMissedMessages).not.toHaveBeenCalled();
		});

		it('neither loads nor marks an Invited Room read', async () => {
			(getSubscriptionByRoomId as jest.Mock).mockResolvedValue({
				rid: 'room-rid',
				status: 'INVITED',
				inviter: { _id: 'inviter-id' }
			});
			const { subscribing } = await subscribeWithoutAnswers('room-rid');
			answerSubscriptions(mockConnections[0]);
			await flushMicrotasksAndTimers();
			await subscribing;
			jest.advanceTimersByTime(1000);

			expect(loadMissedMessages).not.toHaveBeenCalled();
			expect(readMessages).not.toHaveBeenCalled();
		});

		it('does not mark the Room read when the user leaves within the read delay', async () => {
			const { room, subscribing } = await subscribeWithoutAnswers('room-rid');
			answerSubscriptions(mockConnections[0]);
			await flushMicrotasksAndTimers();
			await subscribing;

			await room.unsubscribe();
			jest.advanceTimersByTime(1000);

			expect(readMessages).not.toHaveBeenCalled();
		});
	});
});
