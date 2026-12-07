import { type TAppDatabase } from '~/lib/database/interfaces';

import { hasFileMessage } from './fileMessage';
import { createUploadRecord, copyFileToCacheDirectoryIfNeeded, getUploadPath, isUploadActive, uploadQueue } from './utils';

jest.mock('./fileMessage', () => ({ hasFileMessage: jest.fn(() => Promise.resolve(false)), waitForFileMessage: jest.fn() }));
jest.mock('../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file://cache/', copyAsync: jest.fn(() => Promise.resolve()) }));

const mockFind = jest.fn();
const mockCreate = jest.fn();

const db = {
	get: () => ({ find: mockFind, create: mockCreate, schema: {} }),
	write: (work: () => Promise<unknown>) => work()
} as unknown as TAppDatabase;

const fileInfo = { rid: 'GENERAL', path: '/tmp/pic.jpg', name: 'pic.jpg' } as any;
const uploadPath = getUploadPath(fileInfo.path, fileInfo.rid);

beforeEach(() => {
	mockFind.mockReset();
	mockCreate.mockReset();
	(require('expo-file-system/legacy').copyAsync as jest.Mock).mockClear();
	Object.keys(uploadQueue).forEach(k => delete uploadQueue[k]);
});

describe('getUploadPath / isUploadActive', () => {
	it('composes the deterministic per-room upload path', () => {
		expect(getUploadPath('pic.jpg', 'GENERAL')).toBe('pic.jpg-GENERAL');
	});

	it('isUploadActive true when path present in uploadQueue, false otherwise', () => {
		expect(isUploadActive('/tmp/pic.jpg', 'GENERAL')).toBe(false);
		uploadQueue[getUploadPath('/tmp/pic.jpg', 'GENERAL')] = {} as any;
		expect(isUploadActive('/tmp/pic.jpg', 'GENERAL')).toBe(true);
	});
});

describe('copyFileToCacheDirectoryIfNeeded', () => {
	it('copies only when not-startsWith file:// and name present, returns the new cache path', async () => {
		const { copyAsync } = require('expo-file-system/legacy');
		const result = await copyFileToCacheDirectoryIfNeeded('/tmp/pic.jpg', 'pic.jpg');
		expect(copyAsync).toHaveBeenCalledTimes(1);
		expect(result).toBe('file://cache/pic.jpg');
	});

	it('returns the original path untouched when it already starts file://', async () => {
		const { copyAsync } = require('expo-file-system/legacy');
		const result = await copyFileToCacheDirectoryIfNeeded('file:///tmp/pic.jpg', 'pic.jpg');
		expect(copyAsync).not.toHaveBeenCalled();
		expect(result).toBe('file:///tmp/pic.jpg');
	});

	it('returns original path when name is falsy', async () => {
		const { copyAsync } = require('expo-file-system/legacy');
		const result = await copyFileToCacheDirectoryIfNeeded('/tmp/pic.jpg');
		expect(copyAsync).not.toHaveBeenCalled();
		expect(result).toBe('/tmp/pic.jpg');
	});
});

describe('createUploadRecord', () => {
	it('reuses a stale record left by a crashed/failed upload instead of blocking', async () => {
		const stale: any = { id: uploadPath, database: db, update: jest.fn((cb: (u: any) => void) => cb(stale)) };
		mockFind.mockResolvedValue(stale);
		// uploadQueue is empty -> no live upload -> record is stale

		const record = await createUploadRecord({ db, rid: 'GENERAL', fileInfo, tmid: undefined });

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

		await createUploadRecord({ db, rid: 'GENERAL', fileInfo: { ...fileInfo, msg: 'new caption' }, tmid: 'new-thread' });

		expect(stale).toMatchObject({ tmid: 'new-thread', msg: 'new caption', error: false, fileId: null, cachedFileUri: null });
	});

	describe("when the reused record's message is already stored", () => {
		const sentRecord = (): any => ({
			id: uploadPath,
			database: db,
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

			const record = await createUploadRecord({ db, rid: 'GENERAL', fileInfo, tmid: undefined, isRetry: true });

			expect(record).toBeNull();
			expect(hasFileMessage).toHaveBeenCalledWith(db, { rid: 'GENERAL', fileId: 'file-id' });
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

			const record = await createUploadRecord({ db, rid: 'GENERAL', fileInfo, tmid: undefined });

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

		const record = await createUploadRecord({ db, rid: 'GENERAL', fileInfo, tmid: undefined });

		expect(record).toBe(created);
		expect(createdFields.ts).toBeInstanceOf(Date);
	});
});
