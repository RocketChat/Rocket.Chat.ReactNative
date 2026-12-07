import { waitForFileMessage } from '../fileMessage';
import { getUploadPath, settleInactiveUploads, uploadQueue } from '../utils';

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('~/i18n', () => ({ t: (k: string) => k }));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file://cache' }));
jest.mock('../fileMessage', () => ({
	hasFileMessage: jest.fn(),
	waitForFileMessage: jest.fn((_db: unknown, _rid: string, fileId?: string) => Promise.resolve(fileId === 'sent-file'))
}));
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: { active: { write: (cb: () => Promise<unknown>) => cb() } }
}));

const row = (path: string, error = false, fileId?: string) => {
	const record: any = { path, error, fileId };
	record.update = jest.fn(async (change: (u: any) => void) => change(record));
	record.destroyPermanently = jest.fn(() => Promise.resolve());
	return record;
};

const deletedRow = (path: string) => {
	const record = row(path);
	record.update = jest.fn(() => Promise.reject(new Error('Not allowed to change deleted record')));
	return record;
};

describe('settleInactiveUploads', () => {
	beforeEach(() => {
		Object.keys(uploadQueue).forEach(k => delete uploadQueue[k]);
	});

	it('flags only uploads with no live request', async () => {
		const live = row('/tmp/live');
		const stale = row('/tmp/stale');
		uploadQueue[getUploadPath('/tmp/live', 'rid1')] = {} as any;

		await settleInactiveUploads([live, stale], 'rid1');

		expect(stale.error).toBe(true);
		expect(live.error).toBe(false);
		expect(live.update).not.toHaveBeenCalled();
	});

	it('writes nothing when every upload is live or already failed', async () => {
		uploadQueue[getUploadPath('/tmp/live', 'rid1')] = {} as any;
		const live = row('/tmp/live');
		const failed = row('/tmp/failed', true);

		await settleInactiveUploads([live, failed], 'rid1');

		expect(live.update).not.toHaveBeenCalled();
		expect(failed.update).not.toHaveBeenCalled();
	});

	it('still flags the other stale uploads when one was deleted meanwhile', async () => {
		const removed = deletedRow('/tmp/removed');
		const stale = row('/tmp/stale');

		await settleInactiveUploads([removed, stale], 'rid1');

		expect(stale.error).toBe(true);
	});

	it('removes an upload whose sent message is stored, whether it failed or not', async () => {
		const interrupted = row('/tmp/interrupted', false, 'sent-file');
		const failed = row('/tmp/failed', true, 'sent-file');

		await settleInactiveUploads([interrupted, failed], 'rid1');

		expect(interrupted.destroyPermanently).toHaveBeenCalled();
		expect(failed.destroyPermanently).toHaveBeenCalled();
		expect(interrupted.update).not.toHaveBeenCalled();
	});

	it('flags an upload whose file reached the server but whose message never arrived', async () => {
		const unconfirmed = row('/tmp/unconfirmed', false, 'unconfirmed-file');

		await settleInactiveUploads([unconfirmed], 'rid1');

		expect(waitForFileMessage).toHaveBeenCalledWith(expect.anything(), 'rid1', 'unconfirmed-file');
		expect(unconfirmed.error).toBe(true);
		expect(unconfirmed.destroyPermanently).not.toHaveBeenCalled();
	});

	it('leaves a live upload alone even when its file id is known', async () => {
		uploadQueue[getUploadPath('/tmp/live', 'rid1')] = {} as any;
		const live = row('/tmp/live', false, 'sent-file');

		await settleInactiveUploads([live], 'rid1');

		expect(live.destroyPermanently).not.toHaveBeenCalled();
		expect(live.update).not.toHaveBeenCalled();
	});
});
