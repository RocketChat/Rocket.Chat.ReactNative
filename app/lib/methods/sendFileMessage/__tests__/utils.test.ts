import { type TAppDatabase } from '~/lib/database/interfaces';

import { hasFileMessage } from '../fileMessage';
import {
	beginUploadAttempt,
	createUploadRecord,
	endUploadAttempt,
	getUploadPath,
	type IUploadAttempt,
	isUploadActive
} from '../utils';

jest.mock('../fileMessage', () => ({ hasFileMessage: jest.fn(() => Promise.resolve(false)), waitForFileMessage: jest.fn() }));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		get active() {
			return mockDatabase;
		}
	}
}));

const mockFind = jest.fn();
const mockCreate = jest.fn();

const db = {
	adapter: { dbName: 'server.db' },
	get: () => ({ find: mockFind, create: mockCreate, schema: {} }),
	write: (work: () => Promise<unknown>) => work()
} as unknown as TAppDatabase;
const mockDatabase = db;

const fileInfo = { rid: 'GENERAL', path: '/tmp/pic.jpg', name: 'pic.jpg' } as any;
const uploadPath = getUploadPath(fileInfo.path, fileInfo.rid);
const newAttempt = (): IUploadAttempt => ({ start: jest.fn(), cancel: jest.fn(), ownsRecord: false });

beforeEach(() => {
	mockFind.mockReset();
	mockCreate.mockReset();
});

describe('getUploadPath / isUploadActive', () => {
	it('composes the deterministic per-room upload path', () => {
		expect(getUploadPath('pic.jpg', 'GENERAL')).toBe('pic.jpg-GENERAL');
	});

	it('isUploadActive is true only while an upload attempt for the path runs', () => {
		const activePath = getUploadPath('/tmp/pic.jpg', 'GENERAL');
		expect(isUploadActive('/tmp/pic.jpg', 'GENERAL')).toBe(false);
		const attempt = beginUploadAttempt(activePath);
		expect(isUploadActive('/tmp/pic.jpg', 'GENERAL')).toBe(true);
		endUploadAttempt(activePath, attempt);
		expect(isUploadActive('/tmp/pic.jpg', 'GENERAL')).toBe(false);
	});
});

describe('createUploadRecord', () => {
	it('reuses a stale record left by a crashed/failed upload instead of blocking', async () => {
		const stale: any = { id: uploadPath, database: db, update: jest.fn((cb: (u: any) => void) => cb(stale)) };
		mockFind.mockResolvedValue(stale);

		const record = await createUploadRecord({ db, rid: 'GENERAL', fileInfo, tmid: undefined, attempt: newAttempt() });

		expect(record).toBe(stale);
	});

	it('refreshes the reused record with the new send details', async () => {
		const stale: any = {
			id: uploadPath,
			database: db,
			tmid: 'old-thread',
			msg: 'old caption',
			error: true,
			fileId: 'old-file',
			cachedFileUri: 'file:///documents/old-file/a.jpg'
		};
		stale.update = jest.fn((cb: (u: any) => void) => cb(stale));
		mockFind.mockResolvedValue(stale);

		await createUploadRecord({
			db,
			rid: 'GENERAL',
			fileInfo: { ...fileInfo, msg: 'new caption' },
			tmid: 'new-thread',
			attempt: newAttempt()
		});

		expect(stale).toMatchObject({ tmid: 'new-thread', msg: 'new caption', error: false, fileId: null, cachedFileUri: null });
	});

	describe("when the reused record's message is already stored", () => {
		const sentRecord = (): any => ({
			id: uploadPath,
			database: db,
			tmid: 'thread-id',
			fileId: 'file-id',
			destroyPermanently: jest.fn(() => Promise.resolve()),
			update: jest.fn()
		});

		beforeEach(() => {
			(hasFileMessage as jest.Mock).mockResolvedValueOnce(true);
		});

		it('removes it without sending again on Try again', async () => {
			const sent = sentRecord();
			mockFind.mockResolvedValue(sent);

			const record = await createUploadRecord({
				db,
				rid: 'GENERAL',
				fileInfo,
				tmid: undefined,
				attempt: newAttempt(),
				isRetry: true
			});

			expect(record).toBeNull();
			expect(hasFileMessage).toHaveBeenCalledWith(db, { rid: 'GENERAL', tmid: 'thread-id', fileId: 'file-id' });
			expect(sent.destroyPermanently).toHaveBeenCalled();
			expect(sent.update).not.toHaveBeenCalled();
			expect(mockCreate).not.toHaveBeenCalled();
		});

		it('replaces it with a new record for a fresh send', async () => {
			const sent = sentRecord();
			mockFind.mockResolvedValue(sent);
			const created = { id: uploadPath };
			mockCreate.mockImplementation((build: (u: any) => void) => {
				build({});
				return created;
			});

			const record = await createUploadRecord({ db, rid: 'GENERAL', fileInfo, tmid: undefined, attempt: newAttempt() });

			expect(record).toBe(created);
			expect(sent.destroyPermanently).toHaveBeenCalled();
			expect(sent.update).not.toHaveBeenCalled();
		});
	});

	it('creates a new record when none exists', async () => {
		mockFind.mockRejectedValue(new Error('not found'));
		const created = { id: uploadPath };
		const createdFields: any = {};
		mockCreate.mockImplementation((cb: (u: any) => void) => {
			cb(createdFields);
			return created;
		});

		const attempt = newAttempt();
		const record = await createUploadRecord({ db, rid: 'GENERAL', fileInfo, tmid: undefined, attempt });

		expect(record).toBe(created);
		expect(createdFields.ts).toBeInstanceOf(Date);
		expect(attempt.ownsRecord).toBe(true);
	});
});
