import { type Database } from '@nozbe/watermelondb';
import { BehaviorSubject, Subject } from 'rxjs';

import { hasFileMessage, waitForFileMessage } from '../fileMessage';

const mockCounts: Record<string, Subject<number>> = {};
const mockStoredCounts: Record<string, number> = {};
const mockQueries: unknown[][] = [];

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
			mockQueries.push(conditions);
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
		mockCounts.messages = new Subject<number>();
		mockCounts.thread_messages = new Subject<number>();
	});

	afterEach(() => jest.useRealTimers());

	it('looks for a message in the room whose attachments point at the uploaded file', () => {
		waitForFileMessage(db, 'rid1', 'file-id');

		expect(mockQueries[0]).toEqual([
			{ column: 'rid', value: 'rid1' },
			{ column: 'attachments', value: { like: '%/file-upload/file-id/%' } }
		]);
	});

	it('resolves true once the sent message is stored in either table', async () => {
		const waiting = waitForFileMessage(db, 'rid1', 'file-id');
		mockCounts.messages.next(0);
		expect(await isSettled(waiting)).toBe(false);

		mockCounts.thread_messages.next(1);

		await expect(waiting).resolves.toBe(true);
	});

	it('resolves true when the sent message is already stored', async () => {
		mockCounts.messages = new BehaviorSubject(1) as unknown as Subject<number>;

		await expect(waitForFileMessage(db, 'rid1', 'file-id')).resolves.toBe(true);
	});

	it('resolves false after five seconds when the message never arrives', async () => {
		const waiting = waitForFileMessage(db, 'rid1', 'file-id');

		jest.advanceTimersByTime(4999);
		expect(await isSettled(waiting)).toBe(false);
		jest.advanceTimersByTime(1);

		await expect(waiting).resolves.toBe(false);
	});

	it('resolves false at once without a file id', async () => {
		await expect(waitForFileMessage(db, 'rid1', undefined)).resolves.toBe(false);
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

	it('is true when a thread message holds it', async () => {
		mockStoredCounts.thread_messages = 1;

		await expect(hasFileMessage(db, { rid: 'rid1', fileId: 'file-id' })).resolves.toBe(true);
	});
});
