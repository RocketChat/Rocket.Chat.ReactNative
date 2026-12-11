import { type Database } from '@nozbe/watermelondb';
import { BehaviorSubject, Subject } from 'rxjs';

import { hasFileMessage, waitForFileMessage } from '../fileMessage';

const mockCounts: Record<string, Subject<number>> = {};
const mockStoredCounts: Record<string, number> = {};
const mockQueries: { table: string; conditions: unknown[] }[] = [];
const mockConnection = { connected: true, listeners: new Set<() => void>() };

jest.mock('~/lib/store/auxStore', () => ({
	store: {
		getState: () => ({ meteor: { connected: mockConnection.connected } }),
		subscribe: (listener: () => void) => {
			mockConnection.listeners.add(listener);
			return () => mockConnection.listeners.delete(listener);
		}
	}
}));

const setConnected = (connected: boolean) => {
	mockConnection.connected = connected;
	mockConnection.listeners.forEach(listener => listener());
};

jest.mock('@nozbe/watermelondb', () => ({
	Q: {
		where: (column: string, value: unknown) => ({ column, value }),
		like: (pattern: string) => ({ like: pattern }),
		sanitizeLikeString: (value: string) => value
	}
}));
const db = {
	get: (table: string) => ({
		query: (...conditions: unknown[]) => {
			mockQueries.push({ table, conditions });
			return { observeCount: () => mockCounts[table], fetchCount: () => Promise.resolve(mockStoredCounts[table] ?? 0) };
		}
	})
} as unknown as Database;

const isSettled = async (promise: Promise<boolean>) => {
	let settled = false;
	promise.then(() => (settled = true));
	for (let tick = 0; tick < 5; tick += 1) {
		await Promise.resolve();
	}
	return settled;
};

describe('waitForFileMessage', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockQueries.length = 0;
		mockConnection.connected = true;
		mockConnection.listeners.clear();
		mockCounts.messages = new Subject<number>();
		mockCounts.thread_messages = new Subject<number>();
	});

	afterEach(() => jest.useRealTimers());

	it('looks for a message in the room whose attachments point at the uploaded file', () => {
		waitForFileMessage(db, { rid: 'rid1', fileId: 'file-id' });

		expect(mockQueries).toEqual([
			{
				table: 'messages',
				conditions: [
					{ column: 'rid', value: 'rid1' },
					{ column: 'attachments', value: { like: '%/file-upload/file-id/%' } }
				]
			}
		]);
	});

	it('looks for a thread reply among the messages of its thread, whose rid holds the thread id', () => {
		waitForFileMessage(db, { rid: 'rid1', tmid: 'thread-id', fileId: 'file-id' });

		expect(mockQueries.map(({ table, conditions }) => [table, conditions[0]])).toEqual([
			['messages', { column: 'rid', value: 'rid1' }],
			['thread_messages', { column: 'rid', value: 'thread-id' }]
		]);
	});

	it('resolves true once the sent message is stored in either table', async () => {
		const waiting = waitForFileMessage(db, { rid: 'rid1', tmid: 'thread-id', fileId: 'file-id' });
		mockCounts.messages.next(0);
		expect(await isSettled(waiting)).toBe(false);

		mockCounts.thread_messages.next(1);

		await expect(waiting).resolves.toBe(true);
	});

	it('resolves true when the sent message is already stored', async () => {
		mockCounts.messages = new BehaviorSubject(1) as unknown as Subject<number>;

		await expect(waitForFileMessage(db, { rid: 'rid1', fileId: 'file-id' })).resolves.toBe(true);
	});

	it('resolves false after five seconds when the message never arrives', async () => {
		const waiting = waitForFileMessage(db, { rid: 'rid1', fileId: 'file-id' });

		jest.advanceTimersByTime(4999);
		expect(await isSettled(waiting)).toBe(false);
		jest.advanceTimersByTime(1);

		await expect(waiting).resolves.toBe(false);
	});

	it('keeps waiting while the app is not connected, and gives up five seconds after it connects', async () => {
		setConnected(false);
		const waiting = waitForFileMessage(db, { rid: 'rid1', fileId: 'file-id' });

		jest.advanceTimersByTime(60000);
		expect(await isSettled(waiting)).toBe(false);
		setConnected(true);
		jest.advanceTimersByTime(4999);
		expect(await isSettled(waiting)).toBe(false);
		jest.advanceTimersByTime(1);

		await expect(waiting).resolves.toBe(false);
	});

	it('resolves true when the message arrives after the app connects again', async () => {
		setConnected(false);
		const waiting = waitForFileMessage(db, { rid: 'rid1', fileId: 'file-id' });
		jest.advanceTimersByTime(60000);

		setConnected(true);
		jest.advanceTimersByTime(2000);
		mockCounts.messages.next(1);

		await expect(waiting).resolves.toBe(true);
	});

	it('starts the five seconds again when the connection drops during the wait', async () => {
		const waiting = waitForFileMessage(db, { rid: 'rid1', fileId: 'file-id' });
		jest.advanceTimersByTime(3000);
		setConnected(false);
		jest.advanceTimersByTime(10000);
		setConnected(true);

		jest.advanceTimersByTime(4999);
		expect(await isSettled(waiting)).toBe(false);
		jest.advanceTimersByTime(1);

		await expect(waiting).resolves.toBe(false);
	});

	it('resolves false at once without a file id', async () => {
		await expect(waitForFileMessage(db, { rid: 'rid1', fileId: undefined })).resolves.toBe(false);
	});
});

describe('hasFileMessage', () => {
	beforeEach(() => {
		mockStoredCounts.messages = 0;
		mockStoredCounts.thread_messages = 0;
	});

	it('is false when neither table holds the sent message', async () => {
		await expect(hasFileMessage(db, { rid: 'rid1', fileId: 'file-id' })).resolves.toBe(false);
	});

	it('is true when a reply in the thread holds it', async () => {
		mockStoredCounts.thread_messages = 1;

		await expect(hasFileMessage(db, { rid: 'rid1', tmid: 'thread-id', fileId: 'file-id' })).resolves.toBe(true);
		expect(mockQueries.at(-1)).toEqual({
			table: 'thread_messages',
			conditions: [
				{ column: 'rid', value: 'thread-id' },
				{ column: 'attachments', value: { like: '%/file-upload/file-id/%' } }
			]
		});
	});
});
