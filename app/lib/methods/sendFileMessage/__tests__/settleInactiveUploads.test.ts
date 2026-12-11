import { waitForFileMessage } from '../fileMessage';
import { beginUploadAttempt, endUploadAttempt, getUploadPath, type IUploadAttempt, settleInactiveUploads } from '../utils';

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('~/i18n', () => ({ t: (k: string) => k }));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file://cache' }));
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		get active() {
			return mockActiveDatabase;
		}
	}
}));
jest.mock('../fileMessage', () => ({
	hasFileMessage: jest.fn(),
	waitForFileMessage: jest.fn((_db: unknown, { fileId }: { fileId?: string }) => Promise.resolve(fileId === 'sent-file'))
}));

const uploadsDatabase = { adapter: { dbName: 'server.db' }, write: (work: () => Promise<unknown>) => work() };
const mockActiveDatabase = uploadsDatabase;

const row = (path: string, error = false, fileId?: string) => {
	const record: any = { path, error, fileId, syncStatus: 'synced', database: uploadsDatabase };
	record.update = jest.fn(async (change: (u: any) => void) => change(record));
	record.destroyPermanently = jest.fn(() => Promise.resolve());
	return record;
};

const deletedRow = (path: string) => {
	const record = row(path);
	record.update = jest.fn(() => Promise.reject(new Error('Not allowed to change deleted record')));
	return record;
};

const liveAttempts: { uploadPath: string; attempt: IUploadAttempt }[] = [];

const startUpload = (path: string) => {
	const uploadPath = getUploadPath(path, 'rid1');
	liveAttempts.push({ uploadPath, attempt: beginUploadAttempt(uploadPath) });
};

const holdMessageWait = () => {
	let finishWaiting: (arrived: boolean) => void = () => {};
	const waiting = new Promise<void>(startWaiting => {
		(waitForFileMessage as jest.Mock).mockImplementationOnce(
			() =>
				new Promise<boolean>(resolve => {
					finishWaiting = resolve;
					startWaiting();
				})
		);
	});
	return { waiting, finishWaiting: (arrived: boolean) => finishWaiting(arrived) };
};

describe('settleInactiveUploads', () => {
	afterEach(() => {
		liveAttempts.splice(0).forEach(({ uploadPath, attempt }) => endUploadAttempt(uploadPath, attempt));
	});

	it('flags only uploads with no live request', async () => {
		const live = row('/tmp/live');
		const stale = row('/tmp/stale');
		startUpload('/tmp/live');

		await settleInactiveUploads([live, stale], 'rid1');

		expect(stale.error).toBe(true);
		expect(live.error).toBe(false);
		expect(live.update).not.toHaveBeenCalled();
	});

	it('writes nothing when every upload is live or already failed', async () => {
		startUpload('/tmp/live');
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

		expect(waitForFileMessage).toHaveBeenCalledWith(uploadsDatabase, {
			rid: 'rid1',
			tmid: undefined,
			fileId: 'unconfirmed-file'
		});
		expect(unconfirmed.error).toBe(true);
		expect(unconfirmed.destroyPermanently).not.toHaveBeenCalled();
	});

	it.each([
		['sent again', () => startUpload('/tmp/reused')],
		['reset for another file', () => undefined]
	])('keeps an upload that was %s while waiting for its message', async (_change, startAgain) => {
		const reused = row('/tmp/reused', true, 'sent-file');
		const { waiting, finishWaiting } = holdMessageWait();
		const settling = settleInactiveUploads([reused], 'rid1');
		await waiting;
		startAgain();
		reused.fileId = null;
		reused.error = false;
		finishWaiting(true);
		await settling;

		expect(reused.destroyPermanently).not.toHaveBeenCalled();
		expect(reused.update).not.toHaveBeenCalled();
	});

	it('writes nothing to an upload cancelled while waiting for its message', async () => {
		const cancelled = row('/tmp/cancelled', false, 'unconfirmed-file');
		const { waiting, finishWaiting } = holdMessageWait();
		const settling = settleInactiveUploads([cancelled], 'rid1');
		await waiting;
		cancelled.syncStatus = 'deleted';
		finishWaiting(false);
		await settling;

		expect(cancelled.update).not.toHaveBeenCalled();
		expect(cancelled.destroyPermanently).not.toHaveBeenCalled();
	});

	it('removes a thread reply upload once the reply is stored in its thread', async () => {
		const reply = row('/tmp/reply', true, 'sent-file');
		reply.tmid = 'thread-id';

		await settleInactiveUploads([reply], 'rid1');

		expect(waitForFileMessage).toHaveBeenCalledWith(uploadsDatabase, { rid: 'rid1', tmid: 'thread-id', fileId: 'sent-file' });
		expect(reply.destroyPermanently).toHaveBeenCalled();
	});

	it('leaves a live upload alone even when its file id is known', async () => {
		startUpload('/tmp/live');
		const live = row('/tmp/live', false, 'sent-file');

		await settleInactiveUploads([live], 'rid1');

		expect(live.destroyPermanently).not.toHaveBeenCalled();
		expect(live.update).not.toHaveBeenCalled();
	});
});
