import { type Database } from '@nozbe/watermelondb';
import { BehaviorSubject, Subject } from 'rxjs';

import { waitForSentMessage } from '../waitForSentMessage';

const mockCounts: Record<string, Subject<number>> = {};

jest.mock('@nozbe/watermelondb', () => ({ Q: { where: jest.fn() } }));
const db = {
	get: (table: string) => ({ query: () => ({ observeCount: () => mockCounts[table] }) })
} as unknown as Database;

const isSettled = async (promise: Promise<void>) => {
	let settled = false;
	promise.then(() => (settled = true));
	for (let tick = 0; tick < 5; tick += 1) {
		await Promise.resolve();
	}
	return settled;
};

describe('waitForSentMessage', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockCounts.messages = new Subject<number>();
		mockCounts.thread_messages = new Subject<number>();
	});

	afterEach(() => jest.useRealTimers());

	it('settles once the sent message is stored in either table', async () => {
		const waiting = waitForSentMessage(db, 'message-id');
		mockCounts.messages.next(0);
		expect(await isSettled(waiting)).toBe(false);

		mockCounts.thread_messages.next(1);

		expect(await isSettled(waiting)).toBe(true);
	});

	it('settles when the sent message is already stored', async () => {
		mockCounts.messages = new BehaviorSubject(1) as unknown as Subject<number>;

		expect(await isSettled(waitForSentMessage(db, 'message-id'))).toBe(true);
	});

	it('gives up after five seconds when the message never arrives', async () => {
		const waiting = waitForSentMessage(db, 'message-id');

		jest.advanceTimersByTime(5000);

		expect(await isSettled(waiting)).toBe(true);
	});

	it('settles at once without a message id', async () => {
		expect(await isSettled(waitForSentMessage(db, undefined))).toBe(true);
	});
});
