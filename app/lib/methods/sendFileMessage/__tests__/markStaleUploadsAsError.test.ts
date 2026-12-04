import { getUploadPath, markStaleUploadsAsError, uploadQueue } from '../utils';

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('~/i18n', () => ({ t: (k: string) => k }));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/database/services/Upload', () => ({ getUploadByPath: jest.fn() }));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file://cache' }));
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: { active: { write: (cb: () => Promise<unknown>) => cb() } }
}));

const row = (path: string, error = false) => {
	const record: any = { path, error };
	record.update = jest.fn(async (change: (u: any) => void) => change(record));
	return record;
};

const deletedRow = (path: string) => {
	const record = row(path);
	record.update = jest.fn(() => Promise.reject(new Error('Not allowed to change deleted record')));
	return record;
};

describe('markStaleUploadsAsError', () => {
	beforeEach(() => {
		Object.keys(uploadQueue).forEach(k => delete uploadQueue[k]);
	});

	it('flags only uploads with no live request', async () => {
		const live = row('/tmp/live');
		const stale = row('/tmp/stale');
		uploadQueue[getUploadPath('/tmp/live', 'rid1')] = {} as any;

		await markStaleUploadsAsError([live, stale], 'rid1');

		expect(stale.error).toBe(true);
		expect(live.error).toBe(false);
		expect(live.update).not.toHaveBeenCalled();
	});

	it('writes nothing when every upload is live or already failed', async () => {
		uploadQueue[getUploadPath('/tmp/live', 'rid1')] = {} as any;
		const live = row('/tmp/live');
		const failed = row('/tmp/failed', true);

		await markStaleUploadsAsError([live, failed], 'rid1');

		expect(live.update).not.toHaveBeenCalled();
		expect(failed.update).not.toHaveBeenCalled();
	});

	it('still flags the other stale uploads when one was deleted meanwhile', async () => {
		const removed = deletedRow('/tmp/removed');
		const stale = row('/tmp/stale');

		await markStaleUploadsAsError([removed, stale], 'rid1');

		expect(stale.error).toBe(true);
	});
});
