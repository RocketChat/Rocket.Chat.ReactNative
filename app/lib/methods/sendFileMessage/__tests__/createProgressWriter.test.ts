import { type Database } from '@nozbe/watermelondb';

import { createProgressWriter } from '../utils';

const mockWrite = jest.fn((work: () => Promise<void>) => work());

jest.mock('../fileMessage', () => ({
	hasFileMessage: jest.fn(() => Promise.resolve(false)),
	waitForFileMessage: jest.fn(() => Promise.resolve(false))
}));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/store/auxStore', () => ({ store: { getState: () => ({ server: { server: 'https://server' } }) } }));
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		get active() {
			return mockDatabase;
		}
	}
}));
const db = { write: (work: () => Promise<void>) => mockWrite(work) } as unknown as Database;
const mockDatabase = db;

const uploadRecord = () => {
	const record: any = { progress: 0, syncStatus: 'synced', database: db };
	record.update = jest.fn((change: (u: any) => void) => change(record));
	return record;
};

describe('createProgressWriter', () => {
	beforeEach(() => mockWrite.mockClear());

	it('writes each new whole percentage once', async () => {
		const record = uploadRecord();
		const writeProgress = createProgressWriter(record, 'https://server', () => false);

		await writeProgress(100, 1000);
		await writeProgress(105, 1000);
		await writeProgress(110, 1000);

		expect(mockWrite).toHaveBeenCalledTimes(2);
		expect(record.progress).toBe(11);
	});

	it('skips progress below one percent', async () => {
		const writeProgress = createProgressWriter(uploadRecord(), 'https://server', () => false);

		await writeProgress(1, 1000);

		expect(mockWrite).not.toHaveBeenCalled();
	});

	it('skips progress once the upload is cancelled', async () => {
		const record = uploadRecord();
		const writeProgress = createProgressWriter(record, 'https://server', () => true);

		await writeProgress(500, 1000);

		expect(mockWrite).not.toHaveBeenCalled();
		expect(record.progress).toBe(0);
	});
});
