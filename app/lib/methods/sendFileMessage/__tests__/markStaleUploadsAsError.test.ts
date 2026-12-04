import { getUploadPath, markStaleUploadsAsError, uploadQueue } from '../utils';

const mockBatch = jest.fn();

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('~/i18n', () => ({ t: (k: string) => k }));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/database/services/Upload', () => ({ getUploadByPath: jest.fn() }));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file://cache' }));
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: {
			write: (cb: () => Promise<unknown>) => cb(),
			batch: (...ops: unknown[]) => mockBatch(...ops)
		}
	}
}));

const row = (path: string, error = false) => {
	const record: any = { path, error };
	record.prepareUpdate = jest.fn((change: (u: any) => void) => {
		change(record);
		return record;
	});
	return record;
};

describe('markStaleUploadsAsError', () => {
	beforeEach(() => {
		mockBatch.mockReset();
		Object.keys(uploadQueue).forEach(k => delete uploadQueue[k]);
	});

	it('flags only uploads with no live request', async () => {
		const live = row('/tmp/live');
		const stale = row('/tmp/stale');
		uploadQueue[getUploadPath('/tmp/live', 'rid1')] = {} as any;

		await markStaleUploadsAsError([live, stale], 'rid1');

		expect(stale.error).toBe(true);
		expect(live.error).toBe(false);
		expect(mockBatch).toHaveBeenCalledWith(stale);
	});

	it('writes nothing when every upload is live or already failed', async () => {
		uploadQueue[getUploadPath('/tmp/live', 'rid1')] = {} as any;

		await markStaleUploadsAsError([row('/tmp/live'), row('/tmp/failed', true)], 'rid1');

		expect(mockBatch).not.toHaveBeenCalled();
	});
});
