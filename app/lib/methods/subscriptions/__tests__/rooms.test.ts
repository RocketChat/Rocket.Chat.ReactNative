import { Database, type Model } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

import subscribeRooms, { createOrUpdateSubscription, roomsSubscription } from '../rooms';
import { updateLastOpen } from '../../updateLastOpen';
import { createDirectMessageSubscriptionStub } from '../../createDirectMessageSubscriptionStub';
import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Room from '~/lib/database/model/Room';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { Encryption } from '~/lib/encryption';
import { type TMessageModel } from '~/definitions/IMessage';
import { type TRoomModel } from '~/definitions/IRoom';
import { SubscriptionType, type TSubscriptionModel } from '~/definitions/ISubscription';
import sdk from '~/lib/services/sdk';
import log from '../../helpers/log';

const mockState = {
	room: { subscribedRoom: null as string | null, removalsInFlight: {} },
	server: { version: '8.0.0' },
	login: { user: { id: 'me', username: 'me' } }
};

jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: null } }));
jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		host: 'https://open.rocket.chat',
		onStreamData: jest.fn(() => Promise.resolve({ stop: jest.fn() })),
		subscribeNotifyUser: jest.fn(() => Promise.resolve())
	}
}));
jest.mock('~/lib/store/auxStore', () => ({ store: { getState: () => mockState, dispatch: jest.fn() } }));
jest.mock('~/lib/encryption', () => ({
	Encryption: {
		decryptPendingSubscriptions: jest.fn(),
		decryptPendingMessages: jest.fn(),
		getRoomInstance: jest.fn()
	}
}));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../updateMessages', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../getRoom', () => ({ getRoom: jest.fn() }));
jest.mock('~/lib/apps/actions', () => ({ handlePayloadUserInteraction: jest.fn() }));

const WINDOW_TIME = 500;
const lastMessageAt = new Date('2026-01-02T00:00:00.000Z');

const createDatabase = () =>
	new Database({
		adapter: new LokiJSAdapter({ schema: appSchema, useWebWorker: false, useIncrementalIndexedDB: false }),
		modelClasses: [Subscription, Room, Message, Thread, ThreadMessage]
	});

let db: Database;

const subscriptions = (from = db) => from.get<TSubscriptionModel>('subscriptions');
const messages = (from = db) => from.get<TMessageModel>('messages');
const rooms = (from = db) => from.get<TRoomModel>('rooms');

const storeSubscription = (rid: string, fields: Partial<TSubscriptionModel> = {}, id = rid) =>
	db.write(() =>
		subscriptions().create(row => {
			row._raw.id = id;
			Object.assign(row, { _id: `sub-${rid}`, rid, t: 'c', name: rid, open: true, unread: 0, ...fields });
		})
	);

const subscriptionEvent = (rid: string, fields = {}) => ({ _id: `sub-${rid}`, rid, t: 'c', name: rid, open: true, ...fields });

const messagePayload = (rid: string, fields = {}) => ({
	_id: `message-${rid}`,
	rid,
	msg: `new in ${rid}`,
	ts: lastMessageAt,
	_updatedAt: lastMessageAt,
	u: { _id: 'other', username: 'other' },
	...fields
});

const roomEvent = (rid: string, fields = {}) => ({
	_id: rid,
	t: 'c',
	lm: lastMessageAt,
	_updatedAt: lastMessageAt,
	lastMessage: messagePayload(rid),
	...fields
});

const unreadableLastMessage = { attachments: { length: 1 } };

const receive = (stream: 'subscriptions-changed' | 'rooms-changed', payload: object) => {
	const [[, handler]] = jest.mocked(sdk.onStreamData).mock.calls as unknown as [[string, (message: object) => void]];
	handler({ msg: 'changed', fields: { eventName: `me/${stream}`, args: ['updated', payload] } });
};
const receiveSubscription = (payload: object) => receive('subscriptions-changed', payload);
const receiveRoom = (payload: object) => receive('rooms-changed', payload);

let closeWindowNow = () => {};

const holdWindowTimer = () => {
	const { setTimeout: startTimer, clearTimeout: stopTimer } = globalThis;
	const windowTimer = {} as ReturnType<typeof setTimeout>;
	closeWindowNow = () => {};
	jest.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void, delay?: number) => {
		if (delay !== WINDOW_TIME) {
			return startTimer(callback, delay);
		}
		closeWindowNow = callback;
		return windowTimer;
	}) as typeof setTimeout);
	jest.spyOn(globalThis, 'clearTimeout').mockImplementation(timer => {
		if (timer === windowTimer) {
			closeWindowNow = () => {};
		} else {
			stopTimer(timer);
		}
	});
};

const settle = async () => {
	for (let turn = 0; turn < 10; turn += 1) {
		await db.write(() => Promise.resolve());
		await new Promise(resolve => setImmediate(resolve));
	}
};

const closeWindow = async () => {
	closeWindowNow();
	await settle();
};

beforeEach(() => {
	jest.clearAllMocks();
	holdWindowTimer();
	mockState.room.subscribedRoom = null;
	db = createDatabase();
	Object.assign(database, { active: db });
	subscribeRooms();
});

afterEach(() => {
	roomsSubscription?.stop();
	jest.restoreAllMocks();
});

describe('one window of room and subscription events', () => {
	it('saves every room with one write, one batch and one list notification', async () => {
		await storeSubscription('one');
		await storeSubscription('two');
		await storeSubscription('three');
		const write = jest.spyOn(db, 'write');
		const batch = jest.spyOn(db, 'batch');
		const listChanged = jest.fn();
		subscriptions().experimentalSubscribe(listChanged);

		['one', 'two', 'three'].forEach(rid => {
			receiveRoom(roomEvent(rid));
			receiveSubscription(subscriptionEvent(rid, { unread: 4 }));
		});
		closeWindowNow();
		expect(write).toHaveBeenCalledTimes(1);
		await settle();

		expect(batch).toHaveBeenCalledTimes(1);
		expect(listChanged).toHaveBeenCalledTimes(1);
		for (const rid of ['one', 'two', 'three']) {
			expect(await subscriptions().find(rid)).toMatchObject({ unread: 4, lastMessage: { msg: `new in ${rid}` } });
			expect(await messages().find(`message-${rid}`)).toMatchObject({ msg: `new in ${rid}`, rid });
		}
	});

	it('saves the last of several events for one room', async () => {
		await storeSubscription('room');

		receiveSubscription(subscriptionEvent('room', { unread: 1 }));
		receiveRoom(roomEvent('room', { topic: 'first' }));
		receiveSubscription(subscriptionEvent('room', { unread: 2 }));
		receiveRoom(roomEvent('room', { topic: 'second', lastMessage: messagePayload('room', { _id: 'newest', msg: 'newest' }) }));
		receiveSubscription(subscriptionEvent('room', { unread: 3 }));
		await closeWindow();

		expect(await subscriptions().find('room')).toMatchObject({ unread: 3, topic: 'second', lastMessage: { msg: 'newest' } });
		expect((await messages().query().fetch()).map(({ id }) => id)).toEqual(['newest']);
	});

	it('sweeps pending subscriptions once and pending messages once per room, after the rows are saved', async () => {
		await storeSubscription('one');
		await storeSubscription('two');
		const unreadAtSweep: number[] = [];
		const [one, two] = await subscriptions().query().fetch();
		jest.mocked(Encryption.decryptPendingSubscriptions).mockImplementation(() => {
			unreadAtSweep.push(one.unread, two.unread);
			return Promise.resolve();
		});

		receiveSubscription(subscriptionEvent('one', { unread: 1 }));
		receiveSubscription(subscriptionEvent('two', { unread: 1 }));
		receiveRoom(roomEvent('not-subscribed'));
		await closeWindow();

		expect(unreadAtSweep).toEqual([1, 1]);
		expect(jest.mocked(Encryption.decryptPendingMessages).mock.calls).toEqual([['one'], ['two']]);
		expect(jest.mocked(Encryption.getRoomInstance).mock.calls).toEqual([['one'], ['two']]);
	});
});

describe('a window with more rooms than one write takes', () => {
	const rids = Array.from({ length: 8 }, (_, index) => `room-${index}`);

	it('lets JavaScript run between writes and still saves every room', async () => {
		for (const rid of rids) {
			await storeSubscription(rid);
		}
		const roomsPerTurn: number[] = [];
		let turn = 0;
		subscriptions().experimentalSubscribe(changes => {
			roomsPerTurn[turn] = (roomsPerTurn[turn] ?? 0) + changes.length;
			setTimeout(() => {
				turn += 1;
			}, 0);
		});

		rids.forEach(rid => receiveSubscription(subscriptionEvent(rid, { unread: 1 })));
		await closeWindow();

		expect(roomsPerTurn).toEqual([3, 3, 2]);
		expect((await subscriptions().query().fetch()).every(({ unread }) => unread === 1)).toBe(true);
		expect(Encryption.decryptPendingSubscriptions).toHaveBeenCalledTimes(1);
	});

	it('keeps the newest event when the next window closes before the first one is written', async () => {
		for (const rid of rids) {
			await storeSubscription(rid);
		}

		rids.forEach(rid => receiveSubscription(subscriptionEvent(rid, { unread: 1 })));
		closeWindowNow();
		receiveSubscription(subscriptionEvent('room-7', { unread: 2 }));
		await closeWindow();

		expect((await subscriptions().find('room-7')).unread).toBe(2);
	});
});

describe('a room that cannot be saved', () => {
	it('logs a room that fails to merge and saves the others', async () => {
		await storeSubscription('broken');
		await storeSubscription('healthy');

		receiveRoom(roomEvent('broken', { lastMessage: messagePayload('broken', unreadableLastMessage) }));
		receiveRoom(roomEvent('healthy'));
		await closeWindow();

		expect(log).toHaveBeenCalledTimes(1);
		expect((await subscriptions().find('healthy')).lastMessage?.msg).toBe('new in healthy');
		expect((await subscriptions().find('broken')).lastMessage).toBeFalsy();
	});

	it('logs a room whose row is locked by another change, saves the others and leaves no row locked', async () => {
		const locked = await storeSubscription('locked');
		await storeSubscription('first');
		await storeSubscription('last');
		locked._preparedState = 'update';

		['first', 'locked', 'last'].forEach(rid => receiveSubscription(subscriptionEvent(rid, { unread: 1 })));
		await closeWindow();
		expect(log).toHaveBeenCalledTimes(1);
		expect((await subscriptions().find('first')).unread).toBe(1);
		expect((await subscriptions().find('last')).unread).toBe(1);
		locked._preparedState = null;

		['first', 'locked', 'last'].forEach(rid => receiveSubscription(subscriptionEvent(rid, { unread: 2 })));
		await closeWindow();
		expect(log).toHaveBeenCalledTimes(1);
		expect((await subscriptions().query().fetch()).map(({ unread }) => unread)).toEqual([2, 2, 2]);
	});

	it('saves the other rooms when the database rejects the batch because of one', async () => {
		await storeSubscription('rejected');
		await storeSubscription('first');
		await storeSubscription('last');
		const { batch } = db;
		jest.spyOn(db, 'batch').mockImplementation((...records) => {
			const isRejected = (records.flat() as Model[]).some(record => record.id === 'rejected');
			if (isRejected) {
				(records.flat() as Model[]).forEach(record => {
					record._preparedState = null;
				});
				return Promise.reject(new Error('constraint failed'));
			}
			return batch.apply(db, records as Model[]);
		});
		const saved = jest.fn();
		subscriptions().experimentalSubscribe(changes => changes.forEach(({ record }) => saved(record.id)));

		['first', 'rejected', 'last'].forEach(rid => receiveSubscription(subscriptionEvent(rid, { unread: 1 })));
		await closeWindow();

		expect(saved.mock.calls).toEqual([['first'], ['last']]);
		expect(jest.mocked(log).mock.calls).toEqual([[new Error('constraint failed')]]);
		expect(jest.mocked(Encryption.decryptPendingMessages).mock.calls).toEqual([['first'], ['last']]);
	});

	it('does not let the retry of a rejected batch undo a later window', async () => {
		await storeSubscription('one');
		await storeSubscription('two');
		jest.spyOn(db, 'batch').mockImplementationOnce((...records) => {
			(records.flat() as Model[]).forEach(record => {
				record._preparedState = null;
			});
			return Promise.reject(new Error('constraint failed'));
		});

		['one', 'two'].forEach(rid => receiveSubscription(subscriptionEvent(rid, { unread: 1 })));
		closeWindowNow();
		receiveSubscription(subscriptionEvent('two', { unread: 2 }));
		await closeWindow();

		expect((await subscriptions().find('one')).unread).toBe(1);
		expect((await subscriptions().find('two')).unread).toBe(2);
	});
});

describe('two updates that reach the same row', () => {
	it('saves both rooms when they share one last message', async () => {
		await storeSubscription('one');
		await storeSubscription('two');
		const shared = { _id: 'shared' };
		await db.write(() =>
			messages().create(row => {
				row._raw.id = 'shared';
			})
		);

		receiveRoom(roomEvent('one', { lastMessage: messagePayload('one', shared) }));
		receiveRoom(roomEvent('two', { lastMessage: messagePayload('two', shared) }));
		await closeWindow();

		expect(log).not.toHaveBeenCalled();
		expect((await subscriptions().find('one')).lastMessage?._id).toBe('shared');
		expect((await subscriptions().find('two')).lastMessage?._id).toBe('shared');
		expect((await messages().query().fetch()).map(({ msg }) => msg)).toEqual(['new in two']);
	});

	it('applies both when a room id and a subscription rid lead to one row', async () => {
		await storeSubscription('target');
		await storeSubscription('target', {}, 'alias');

		receiveSubscription(subscriptionEvent('target', { unread: 3 }));
		receiveRoom(roomEvent('alias', { lastMessage: null, topic: 'from the room' }));
		await closeWindow();

		expect(log).not.toHaveBeenCalled();
		expect((await subscriptions().find('target')).topic).toBe('from the room');
		expect(jest.mocked(Encryption.decryptPendingMessages).mock.calls).toEqual([['target']]);
	});

	it('fills in the stub row of a new direct message instead of adding a second one', async () => {
		await createDirectMessageSubscriptionStub({ rid: 'meother', username: 'other' });

		receiveRoom(roomEvent('meother', { t: 'd' }));
		receiveSubscription(subscriptionEvent('meother', { t: 'd', name: 'other', unread: 1 }));
		await closeWindow();

		const rows = await subscriptions().query().fetch();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ _id: 'sub-meother', unread: 1, lastMessage: { msg: 'new in meother' } });
	});
});

describe('changes made while the write waits', () => {
	it('keeps a Last Open saved after the window closed', async () => {
		const row = await storeSubscription('room', { lastOpen: new Date(1) });
		const newerLastOpen = new Date(2);
		db.write(async () => {
			await new Promise(resolve => setImmediate(resolve));
			await row.update(s => {
				s.lastOpen = newerLastOpen;
			});
		});

		receiveRoom(roomEvent('room'));
		await closeWindow();

		expect(row.lastMessage?.msg).toBe('new in room');
		expect(row.lastOpen).toEqual(newerLastOpen);
	});

	it('writes to the workspace that received the events when the workspace changes before the write runs', async () => {
		await storeSubscription('room');
		const nextWorkspace = createDatabase();
		let releaseWriter = () => {};
		db.write(
			() =>
				new Promise<void>(resolve => {
					releaseWriter = resolve;
				})
		);

		receiveRoom(roomEvent('room'));
		closeWindowNow();
		Object.assign(database, { active: nextWorkspace });
		releaseWriter();
		await settle();

		expect((await subscriptions().find('room')).lastMessage?.msg).toBe('new in room');
		expect(await messages().query().fetchCount()).toBe(1);
		expect(await subscriptions(nextWorkspace).query().fetchCount()).toBe(0);
		expect(await messages(nextWorkspace).query().fetchCount()).toBe(0);
	});

	it('writes nothing after a logout stops the stream between two writes of one window', async () => {
		const rids = ['room-1', 'room-2', 'room-3', 'room-4'];
		for (const rid of rids) {
			await storeSubscription(rid);
		}
		const unsubscribe = subscriptions().experimentalSubscribe(() => {
			unsubscribe();
			roomsSubscription?.stop();
		});

		rids.forEach(rid => receiveRoom(roomEvent(rid)));
		await closeWindow();

		expect((await messages().query().fetch()).map(({ rid }) => rid)).toEqual(['room-1', 'room-2', 'room-3']);
		expect((await subscriptions().find('room-4')).lastMessage).toBeFalsy();
		expect(jest.mocked(Encryption.decryptPendingMessages).mock.calls).toEqual([['room-1'], ['room-2'], ['room-3']]);
	});

	it('drops the window when the stream stops before it closes', async () => {
		await storeSubscription('room');
		const write = jest.spyOn(db, 'write');

		receiveRoom(roomEvent('room'));
		roomsSubscription?.stop();
		closeWindowNow();

		expect(write).not.toHaveBeenCalled();
	});
});

describe('rules for each room', () => {
	const queuedOmnichannel = { t: 'l', onHold: true, waitingResponse: true };

	it('skips only the queued Omnichannel room', async () => {
		await storeSubscription('queued', { t: SubscriptionType.OMNICHANNEL });
		await storeSubscription('other');

		receiveRoom(roomEvent('queued', queuedOmnichannel));
		receiveRoom(roomEvent('other'));
		await closeWindow();

		expect((await subscriptions().find('queued')).lastMessage).toBeFalsy();
		expect((await subscriptions().find('other')).lastMessage?.msg).toBe('new in other');
	});

	it('saves a queued Omnichannel room when its subscription changed in the same window', async () => {
		await storeSubscription('queued', { t: SubscriptionType.OMNICHANNEL });

		receiveRoom(roomEvent('queued', queuedOmnichannel));
		receiveSubscription(subscriptionEvent('queued', { t: 'l', unread: 1 }));
		await closeWindow();

		expect(await subscriptions().find('queued')).toMatchObject({ unread: 1, lastMessage: { msg: 'new in queued' } });
	});

	it('saves only a room row while not subscribed, once, without costing the other rooms their write', async () => {
		await storeSubscription('room');
		const write = jest.spyOn(db, 'write');
		receiveRoom(roomEvent('not-subscribed', { ro: true }));
		await closeWindow();
		write.mockClear();

		receiveRoom(roomEvent('not-subscribed', { ro: false }));
		receiveRoom(roomEvent('room'));
		closeWindowNow();
		await new Promise(resolve => setImmediate(resolve));

		expect(write).toHaveBeenCalledTimes(1);
		expect((await rooms().query().fetch()).map(({ id, ro }) => ({ id, ro }))).toEqual([{ id: 'not-subscribed', ro: true }]);
		expect((await subscriptions().query().fetch()).map(({ rid }) => rid)).toEqual(['room']);
		expect((await messages().query().fetch()).map(({ id }) => id)).toEqual(['message-room']);
	});

	it('leaves the database writable after a window with only a room the user is not subscribed to', async () => {
		receiveRoom(roomEvent('not-subscribed'));
		closeWindowNow();

		await storeSubscription('later');
		await settle();

		expect((await rooms().query().fetch()).map(({ id }) => id)).toEqual(['not-subscribed']);
		expect((await subscriptions().query().fetch()).map(({ id }) => id)).toEqual(['later']);
	});

	it('leaves the last message of the open room to the room itself', async () => {
		await storeSubscription('open');
		await storeSubscription('closed');
		mockState.room.subscribedRoom = 'open';

		receiveRoom(roomEvent('open'));
		receiveRoom(roomEvent('closed'));
		await closeWindow();

		expect((await subscriptions().find('open')).lastMessage?.msg).toBe('new in open');
		expect((await messages().query().fetch()).map(({ id }) => id)).toEqual(['message-closed']);
	});

	it('shows a closed announcement banner again only when the announcement changed', async () => {
		await storeSubscription('changed', { announcement: 'old', bannerClosed: true });
		await storeSubscription('same', { announcement: 'old', bannerClosed: true });

		receiveRoom(roomEvent('changed', { announcement: 'new' }));
		receiveRoom(roomEvent('same', { announcement: 'old' }));
		await closeWindow();

		expect(await subscriptions().find('changed')).toMatchObject({ announcement: 'new', bannerClosed: false });
		expect(await subscriptions().find('same')).toMatchObject({ announcement: 'old', bannerClosed: true });
	});

	it('changes the hidden unread status only when the subscription event carries it', async () => {
		await storeSubscription('carried', { hideUnreadStatus: true });
		await storeSubscription('missing', { hideUnreadStatus: true });

		receiveSubscription(subscriptionEvent('carried', { hideUnreadStatus: false }));
		receiveSubscription(subscriptionEvent('missing'));
		await closeWindow();

		expect((await subscriptions().find('carried')).hideUnreadStatus).toBe(false);
		expect((await subscriptions().find('missing')).hideUnreadStatus).toBe(true);
	});

	it('sorts a new room by the time it arrived and a known room by its last message', async () => {
		await storeSubscription('known');
		const startedAt = Date.now();

		['known', 'new'].forEach(rid => {
			receiveSubscription(subscriptionEvent(rid));
			receiveRoom(roomEvent(rid));
		});
		await closeWindow();

		expect((await subscriptions().find('known')).roomUpdatedAt).toEqual(lastMessageAt);
		expect(Number((await subscriptions().find('new')).roomUpdatedAt)).toBeGreaterThanOrEqual(startedAt);
	});
});

describe('createOrUpdateSubscription', () => {
	it('resolves once the row is saved', async () => {
		await createOrUpdateSubscription(subscriptionEvent('room', { unread: 2 }) as any, roomEvent('room') as any);

		expect(await subscriptions().find('room')).toMatchObject({ unread: 2, lastMessage: { msg: 'new in room' } });
		expect(jest.mocked(Encryption.getRoomInstance).mock.calls).toEqual([['room']]);
	});

	it('does not leave a prepared subscription visible to a concurrent updateLastOpen', async () => {
		const row = await storeSubscription('room');
		const find = messages().find.bind(messages());
		jest.spyOn(messages(), 'find').mockImplementation(async id => {
			await new Promise(resolve => setImmediate(resolve));
			return find(id);
		});

		await Promise.all([
			createOrUpdateSubscription(subscriptionEvent('room') as any, roomEvent('room') as any),
			updateLastOpen('room', [{ _updatedAt: '2026-01-01T12:00:00.000Z' }])
		]);

		expect(log).not.toHaveBeenCalled();
		expect(row.lastOpen).toEqual(new Date('2026-01-01T12:00:00.000Z'));
	});
});
