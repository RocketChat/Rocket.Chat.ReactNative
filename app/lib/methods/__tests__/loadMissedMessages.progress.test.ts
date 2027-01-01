import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { loadMissedMessages } from '~/lib/methods/loadMissedMessages';
import sdk from '~/lib/services/sdk';

const mockServer = { version: '7.4.0' };

jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: null } }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/encryption', () => ({
	Encryption: { decryptMessages: (messages: unknown) => Promise.resolve(messages) }
}));
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ server: mockServer, settings: {} }), dispatch: jest.fn() }
}));
jest.mock('~/lib/services/sdk', () => ({ __esModule: true, default: { get: jest.fn() } }));

type SyncType = 'UPDATED' | 'DELETED';
type SyncParams = { type?: SyncType; next?: number | string; count: number; lastUpdate?: string };
type ServerRow = { _id: string; changedAt: number };

const RID = 'ROOM_ID';
const CALLS_PER_MINUTE = 10;
const START = Date.UTC(2026, 0, 1);
const minute = (index: number) => START + index * 60000;
const HOUR = 60 * 60000;
const DAY = 24 * HOUR;
const RECENT_WINDOW = 3 * DAY;

const serverRows: Record<SyncType, ServerRow[]> = { UPDATED: [], DELETED: [] };
const requests: SyncParams[] = [];
let callsThisMinute = 0;
let formatCursor = (row: ServerRow) => String(row.changedAt);
let beforeAnswer: (params: SyncParams) => Promise<void> | void = () => {};

const serializeMessage = ({ _id, changedAt }: ServerRow) => ({
	_id,
	rid: RID,
	msg: _id,
	ts: new Date(changedAt).toISOString(),
	_updatedAt: new Date(changedAt).toISOString(),
	u: { _id: 'user', username: 'user' }
});

const serializeDeletion = ({ _id, changedAt }: ServerRow) => ({ _id, _deletedAt: new Date(changedAt).toISOString() });

const answerSync = ({ type, next, count, lastUpdate }: SyncParams) => {
	if (!type) {
		const since = new Date(lastUpdate as string).getTime();
		return {
			result: {
				updated: serverRows.UPDATED.filter(row => row.changedAt > since).map(serializeMessage),
				deleted: serverRows.DELETED.filter(row => row.changedAt > since).map(serializeDeletion)
			}
		};
	}
	const pending = serverRows[type].filter(row => row.changedAt > parseInt(String(next), 10));
	const page = pending.slice(0, count);
	return {
		result: {
			updated: type === 'UPDATED' ? page.map(serializeMessage) : [],
			deleted: type === 'DELETED' ? page.map(serializeDeletion) : [],
			cursor: { next: pending.length > count ? formatCursor(page[page.length - 1]) : null }
		}
	};
};

const answer = async (path: string, params: SyncParams) => {
	requests.push(params);
	callsThisMinute += 1;
	if (callsThisMinute > CALLS_PER_MINUTE) {
		throw { status: 429, data: { success: false, error: 'error-too-many-requests' } };
	}
	if (path !== 'chat.syncMessages') {
		return { success: true, messages: serverRows.UPDATED.slice(-params.count).reverse().map(serializeMessage) };
	}
	const response = answerSync(params);
	await beforeAnswer(params);
	return response;
};

const createSubscription = (lastOpen: Date | null) =>
	database.active.write(async () => {
		const subscriptions = database.active.get('subscriptions');
		await subscriptions.create(subscription => {
			subscription._raw = sanitizedRaw({ id: RID }, subscriptions.schema);
			Object.assign(subscription, { _id: RID, rid: RID, t: 'c', lastOpen });
		});
	});

const storeMessages = (rows: ServerRow[]) =>
	database.active.write(async () => {
		const messages = database.active.get('messages');
		await database.active.batch(
			...rows.map(row =>
				messages.prepareCreate(message => {
					message._raw = sanitizedRaw({ id: row._id, rid: RID }, messages.schema);
					Object.assign(message, { ts: new Date(row.changedAt), _updatedAt: new Date(row.changedAt) });
				})
			)
		);
	});

const storedIds = async () => (await database.active.get('messages').query().fetch()).map(message => message.id);

const readCursor = async () => (await database.active.get('subscriptions').find(RID)).lastOpen?.getTime() ?? null;

const untilWalkEnds = async () => {
	let seen = -1;
	while (seen !== requests.length) {
		seen = requests.length;
		await new Promise(resolve => setTimeout(resolve, 40));
	}
};

const openRoomInANewMinute = async () => {
	callsThisMinute = 0;
	requests.length = 0;
	await loadMissedMessages({ rid: RID });
	await untilWalkEnds();
};

const buildRows = (prefix: string, count: number, changedAt: (index: number) => number): ServerRow[] =>
	Array.from({ length: count }, (_, index) => ({ _id: `${prefix}-${index + 1}`, changedAt: changedAt(index + 1) }));

const setDeviceClock = (time: number) => jest.spyOn(Date, 'now').mockReturnValue(time);

describe('loadMissedMessages progress', () => {
	beforeEach(() => {
		setDeviceClock(START + 30 * DAY);
		mockServer.version = '7.4.0';
		serverRows.UPDATED = [];
		serverRows.DELETED = [];
		formatCursor = row => String(row.changedAt);
		beforeAnswer = () => {};
		jest.mocked(sdk.get).mockImplementation(answer as never);
		const adapter = new LokiJSAdapter({ schema: appSchema, useWebWorker: false, useIncrementalIndexedDB: false });
		Object.assign(database, {
			active: new Database({ adapter, modelClasses: [Message, Subscription, Thread, ThreadMessage] as never })
		});
	});

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('continues from the last stored page when the server refuses the tenth page', async () => {
		serverRows.UPDATED = buildRows('missed', 1000, minute);
		await createSubscription(new Date(START));

		await openRoomInANewMinute();
		expect(await storedIds()).toHaveLength(450);
		expect(await readCursor()).toBe(minute(450));

		await openRoomInANewMinute();
		expect(requests[0].next).toBe(minute(450));
		expect(await storedIds()).toHaveLength(900);

		await openRoomInANewMinute();
		expect(await storedIds()).toHaveLength(1000);
		expect(await readCursor()).toBe(minute(1000));
	});

	it('holds the cursor at the pending deletes when the updates are further ahead', async () => {
		serverRows.UPDATED = buildRows('missed', 1000, minute);
		serverRows.DELETED = buildRows('deleted', 600, index => minute(index / 2));
		await createSubscription(new Date(START));

		await openRoomInANewMinute();

		expect(await storedIds()).toHaveLength(250);
		expect(await readCursor()).toBe(minute(125));
	});

	it('applies every delete on the next open when the deletes fail after the updates drained', async () => {
		serverRows.UPDATED = buildRows('missed', 60, index => minute(index * 10));
		serverRows.DELETED = buildRows('deleted', 200, minute);
		await createSubscription(new Date(START));
		await storeMessages(serverRows.DELETED.map(row => ({ ...row, changedAt: START })));
		beforeAnswer = ({ type, next }) => {
			if (type === 'DELETED' && Number(next) === minute(100)) {
				throw new Error('network');
			}
		};

		await openRoomInANewMinute();
		expect(await readCursor()).toBe(minute(100));

		beforeAnswer = () => {};
		await openRoomInANewMinute();

		expect((await storedIds()).filter(id => id.startsWith('deleted'))).toEqual([]);
		expect(await readCursor()).toBe(minute(600));
	});

	it('leaves the cursor alone while deletes are pending and no update arrived', async () => {
		serverRows.DELETED = buildRows('deleted', 120, minute);
		await createSubscription(new Date(START));

		await openRoomInANewMinute();

		expect(requests.filter(({ type }) => type === 'DELETED')).toHaveLength(3);
		expect(await readCursor()).toBe(START);
	});

	it('saves the timestamp of compound cursors', async () => {
		formatCursor = row => `${row.changedAt}_${row._id}`;
		serverRows.UPDATED = buildRows('missed', 1000, minute);
		serverRows.DELETED = buildRows('deleted', 600, index => minute(index / 2));
		await createSubscription(new Date(START));

		await openRoomInANewMinute();

		expect(requests[2].next).toBe(`${minute(50)}_missed-50`);
		expect(await readCursor()).toBe(minute(125));
	});

	it('syncs in one request and saves the newest update before 7.1', async () => {
		mockServer.version = '7.0.0';
		serverRows.UPDATED = buildRows('missed', 120, minute);
		serverRows.DELETED = buildRows('deleted', 120, index => minute(index * 2));
		await createSubscription(new Date(START));

		await openRoomInANewMinute();

		expect(requests).toEqual([{ roomId: RID, lastUpdate: new Date(START).toISOString() }]);
		expect(await storedIds()).toHaveLength(120);
		expect(await readCursor()).toBe(minute(120));
	});

	it.each([
		['its first page', START],
		['a later page', minute(100)]
	])('stores nothing and writes no cursor when Clear cache lands while the walk fetches %s', async (_page, cursor) => {
		serverRows.UPDATED = buildRows('missed', 300, minute);
		await createSubscription(new Date(START));
		beforeAnswer = async ({ type, next }) => {
			if (type === 'UPDATED' && Number(next) === cursor) {
				await database.active.write(() => database.active.unsafeResetDatabase());
				await createSubscription(null);
			}
		};

		await openRoomInANewMinute();

		expect(requests.filter(({ type, next }) => type === 'UPDATED' && Number(next) > cursor)).toEqual([]);
		expect(await storedIds()).toEqual([]);
		expect(await readCursor()).toBeNull();
	});

	it('seeds the cursor from the history on a first load', async () => {
		serverRows.UPDATED = buildRows('missed', 300, minute);
		await createSubscription(null);

		await openRoomInANewMinute();

		expect(requests.filter(({ type }) => type)).toEqual([]);
		expect(await readCursor()).toBe(minute(300));
	});

	describe('with a recent cursor', () => {
		beforeEach(() => {
			setDeviceClock(START + RECENT_WINDOW - 1);
		});

		it('stores the updates and applies the deletes from one call', async () => {
			serverRows.UPDATED = buildRows('missed', 120, minute);
			serverRows.DELETED = buildRows('deleted', 60, minute);
			await createSubscription(new Date(START));
			await storeMessages(serverRows.DELETED.map(row => ({ ...row, changedAt: START })));

			await openRoomInANewMinute();

			expect(requests).toEqual([{ roomId: RID, lastUpdate: new Date(START).toISOString() }]);
			expect((await storedIds()).sort()).toEqual(serverRows.UPDATED.map(row => row._id).sort());
			expect(await readCursor()).toBe(minute(120));
		});

		it('stores every message when more than a page share one _updatedAt', async () => {
			serverRows.UPDATED = buildRows('missed', 120, () => minute(1));
			await createSubscription(new Date(START));

			await openRoomInANewMinute();

			expect(await storedIds()).toHaveLength(120);
			expect(await readCursor()).toBe(minute(1));
		});

		it('stores nothing and writes no cursor when Clear cache lands during the call', async () => {
			serverRows.UPDATED = buildRows('missed', 3, minute);
			await createSubscription(new Date(START));
			beforeAnswer = async () => {
				await database.active.write(() => database.active.unsafeResetDatabase());
				await createSubscription(null);
			};

			await openRoomInANewMinute();

			expect(await storedIds()).toEqual([]);
			expect(await readCursor()).toBeNull();
		});

		it('keeps the cursor and sends nothing else when the call fails', async () => {
			serverRows.UPDATED = buildRows('missed', 3, minute);
			await createSubscription(new Date(START));
			beforeAnswer = () => {
				throw new Error('network');
			};

			await expect(openRoomInANewMinute()).rejects.toThrow('network');
			await untilWalkEnds();

			expect(requests).toHaveLength(1);
			expect(await storedIds()).toEqual([]);
			expect(await readCursor()).toBe(START);
		});
	});

	it.each([
		['the cursor is as old as the window', START + RECENT_WINDOW],
		['the device clock is far behind', START - 90 * DAY]
	])('pages when %s', async (_reason, deviceTime) => {
		setDeviceClock(deviceTime);
		serverRows.UPDATED = buildRows('missed', 3, minute);
		await createSubscription(new Date(START));

		await openRoomInANewMinute();

		expect(requests.map(({ type }) => type)).toEqual(['UPDATED', 'DELETED']);
		expect(await storedIds()).toHaveLength(3);
	});

	it('keeps paging when the saved progress of a long walk becomes recent', async () => {
		serverRows.UPDATED = buildRows('missed', 200, index => START + index * HOUR);
		await createSubscription(new Date(START));
		setDeviceClock(START + 200 * HOUR);

		await openRoomInANewMinute();

		expect(requests.filter(({ type }) => !type)).toEqual([]);
		expect(await storedIds()).toHaveLength(200);
		expect(await readCursor()).toBe(START + 200 * HOUR);
	});
});
