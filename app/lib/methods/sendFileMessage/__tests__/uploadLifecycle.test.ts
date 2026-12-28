import { Alert } from 'react-native';
import { copyAsync, deleteAsync } from 'expo-file-system/legacy';

import database from '~/lib/database';
import { sendFileMessage } from '../sendFileMessage';
import { sendFileMessageV2 } from '../sendFileMessageV2';
import { cancelUpload, getUploadPath, isUploadActive, uploadQueue, UploadNotSavedError } from '../utils';

type UploadRow = {
	id: string;
	path: string;
	error: boolean;
	progress: number;
	update: (change: (row: UploadRow) => void) => Promise<void>;
	destroyPermanently: () => Promise<void>;
};

type PendingSend = { uri: string; resolve: (response: unknown) => void; reject: (error: unknown) => void };

const mockRows = new Map<string, UploadRow>();
const mockFiles = new Map<string, string>();
const mockSends: PendingSend[] = [];
const mockCancelledSends: PendingSend[] = [];

jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));
jest.mock('~/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../helpers/fetch', () => ({ __esModule: true, default: jest.fn(() => Promise.resolve({})) }));
jest.mock('~/lib/database/services/Upload', () => ({
	getUploadByPath: (id: string) => Promise.resolve(mockRows.get(id) ?? null)
}));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => {
	const directories = new Set(['file://cache/']);
	return {
		cacheDirectory: 'file://cache/',
		makeDirectoryAsync: jest.fn(async (directory: string) => {
			directories.add(directory);
		}),
		copyAsync: jest.fn(async ({ from, to }: { from: string; to: string }) => {
			if (!directories.has(to.slice(0, to.lastIndexOf('/') + 1))) {
				throw new Error(`Directory of ${to} does not exist`);
			}
			mockFiles.set(to, mockFiles.get(from) ?? '');
		}),
		deleteAsync: jest.fn(async (path: string) => {
			[...mockFiles.keys()].filter(file => file.startsWith(path)).forEach(file => mockFiles.delete(file));
		})
	};
});
jest.mock('~/lib/encryption', () => ({
	Encryption: {
		encryptFile: jest.fn((_rid: string, file: unknown) =>
			Promise.resolve({ file, getContent: undefined, fileContent: undefined })
		)
	}
}));
jest.mock('../../helpers/fileUpload', () => ({
	__esModule: true,
	default: class {
		private pending?: PendingSend;

		private uri: string;

		constructor(_url: string, _headers: unknown, formData: { name: string; uri?: string }[]) {
			this.uri = formData.find(({ name }) => name === 'file')?.uri ?? '';
		}

		send() {
			return new Promise((resolve, reject) => {
				this.pending = { uri: this.uri, resolve, reject };
				mockSends.push(this.pending);
			});
		}

		cancel() {
			if (this.pending) {
				mockCancelledSends.push(this.pending);
			}
		}
	}
}));

jest.mock('~/lib/database', () => {
	const createRow = (id: string): UploadRow => {
		const row: UploadRow = {
			id,
			path: '',
			error: false,
			progress: 0,
			update: async change => change(row),
			destroyPermanently: async () => {
				mockRows.delete(id);
			}
		};
		return row;
	};
	const uploads = {
		schema: {},
		find: async (id: string) => {
			const row = mockRows.get(id);
			if (!row) {
				throw new Error(`Record uploads#${id} not found`);
			}
			return row;
		},
		create: async (build: (row: UploadRow & { _raw?: { id: string } }) => void) => {
			const draft: UploadRow & { _raw?: { id: string } } = createRow('');
			build(draft);
			const row = Object.assign(createRow(draft._raw!.id), { path: draft.path });
			mockRows.set(row.id, row);
			return row;
		}
	};
	return {
		__esModule: true,
		default: { active: { get: () => uploads, write: (work: () => Promise<unknown>) => work() } }
	};
});

const rid = 'room-id';
const server = 'https://server';
const user = { id: 'user-id', token: 'token' };
const file = () => ({ rid, path: 'file:///tmp/pic.jpg', name: 'pic.jpg', type: 'image/jpeg', size: 1 }) as any;
const uploadPath = getUploadPath('file:///tmp/pic.jpg', rid);

const flush = () => new Promise(resolve => setImmediate(resolve));

const latestSend = () => mockSends[mockSends.length - 1];

const pickedFile = (path: string, content: string) => {
	mockFiles.set(path, content);
	return { ...file(), path, name: 'report.pdf' };
};

const cacheCopies = () => [...mockFiles.keys()].filter(path => path.startsWith('file://cache/'));

beforeEach(() => {
	mockRows.clear();
	mockFiles.clear();
	mockSends.length = 0;
	mockCancelledSends.length = 0;
	Object.keys(uploadQueue).forEach(key => delete uploadQueue[key]);
	(Alert.alert as jest.Mock).mockClear();
	jest.spyOn(console, 'error').mockImplementation(() => {});
	jest.spyOn(console, 'log').mockImplementation(() => {});
});

describe.each([
	['sendFileMessageV2', sendFileMessageV2, { file: { _id: 'file-id', url: '/file' } }],
	['sendFileMessage (servers below 6.10)', sendFileMessage, {}]
])('%s upload lifecycle', (_name, send, acceptedResponse) => {
	it('sends the same file again after the server rejected it', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		expect(mockSends).toHaveLength(2);
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('sends the same file again after it was sent', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await expect(first).resolves.toBeUndefined();
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		expect(mockSends).toHaveLength(2);
		latestSend().resolve(acceptedResponse);
		await second;
	});

	it('refuses a second send while the first is uploading, without failing the running upload', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();

		await expect(send(rid, file(), undefined, server, user)).resolves.toBeUndefined();
		expect(Alert.alert).toHaveBeenCalledWith('FileUpload_Error', 'Upload_in_progress');
		expect(mockRows.get(uploadPath)?.error).toBe(false);
		expect(mockSends).toHaveLength(1);

		latestSend().resolve(acceptedResponse);
		await expect(first).resolves.toBeUndefined();
	});

	it('settles a cancelled upload quietly and lets the file be sent again', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		mockCancelledSends[0].reject(new Error('Upload Cancelled'));
		await expect(first).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
	});

	it('keeps the new upload running when a cancelled upload settles after the file was sent again', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(mockSends).toHaveLength(2);

		mockCancelledSends[0].reject(new Error('Upload Cancelled'));
		await expect(first).resolves.toBeUndefined();
		expect(mockRows.get(uploadPath)?.error).toBe(false);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(true);

		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);
	});

	it('marks the row failed when the server rejects a file that was copied to the cache first', async () => {
		const sharedPath = 'content://media/pic.jpg';
		const sent = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(sent).rejects.toEqual({ status: 403 });
		expect(mockRows.get(getUploadPath(sharedPath, rid))?.error).toBe(true);
	});

	it('marks the row failed when copying the file to the cache fails, and lets the file be sent again', async () => {
		const sharedPath = 'content://media/pic.jpg';
		const copyError = new Error('copy failed');
		(copyAsync as jest.Mock).mockRejectedValueOnce(copyError);
		await expect(send(rid, { ...file(), path: sharedPath }, undefined, server, user)).rejects.toBe(copyError);
		expect(mockRows.get(getUploadPath(sharedPath, rid))?.error).toBe(true);
		expect(isUploadActive(sharedPath, rid)).toBe(false);

		const second = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		expect(mockSends).toHaveLength(1);
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockRows.has(getUploadPath(sharedPath, rid))).toBe(false);
	});

	it('sends two picked files with the same name with their own content and name', async () => {
		const sends = [
			send(rid, pickedFile('content://downloads/1', 'first report'), undefined, server, user),
			send(rid, pickedFile('content://documents/2', 'second report'), undefined, server, user)
		];
		await flush();

		expect(mockSends.map(({ uri }) => mockFiles.get(uri))).toEqual(['first report', 'second report']);
		expect(mockSends.map(({ uri }) => uri.split('/').pop())).toEqual(['report.pdf', 'report.pdf']);

		mockSends.forEach(({ resolve }) => resolve(acceptedResponse));
		await Promise.all(sends);
	});

	it('keeps the other cache copy when one of two files with the same name finishes first', async () => {
		const first = send(rid, pickedFile('content://downloads/1', 'first report'), undefined, server, user);
		const second = send(rid, pickedFile('content://documents/2', 'second report'), undefined, server, user);
		await flush();

		mockSends[0].resolve(acceptedResponse);
		await first;
		expect(cacheCopies().map(path => mockFiles.get(path))).toEqual(['second report']);

		mockSends[1].resolve(acceptedResponse);
		await second;
		expect(cacheCopies()).toEqual([]);
	});

	it('copies the picked file again on Try again after a failed upload deleted its cache copy', async () => {
		const picked = pickedFile('content://downloads/1', 'first report');
		const first = send(rid, picked, undefined, server, user);
		await flush();
		latestSend().reject({ status: 500 });
		await expect(first).rejects.toEqual({ status: 500 });
		expect(cacheCopies()).toEqual([]);

		const retry = send(rid, picked, undefined, server, user, true);
		await flush();
		expect(mockFiles.get(latestSend().uri)).toBe('first report');
		latestSend().resolve(acceptedResponse);
		await retry;
	});

	it('deletes the cache copy of a cancelled upload', async () => {
		const picked = pickedFile('content://downloads/1', 'first report');
		const sent = send(rid, picked, undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(getUploadPath(picked.path, rid)) as any, rid);
		mockCancelledSends[0].reject(new Error('Upload Cancelled'));
		await sent;

		expect(cacheCopies()).toEqual([]);
	});

	it('keeps the original of a file that needed no cache copy', async () => {
		mockFiles.set('file:///tmp/pic.jpg', 'picture');
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await sent;

		expect(mockFiles.get('file:///tmp/pic.jpg')).toBe('picture');
	});

	it('still completes a sent upload when its cache copy cannot be deleted', async () => {
		(deleteAsync as jest.Mock).mockRejectedValueOnce(new Error('delete failed'));
		const picked = pickedFile('content://downloads/1', 'first report');
		const sent = send(rid, picked, undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);

		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(getUploadPath(picked.path, rid))).toBe(false);
	});

	it('reports the upload as never saved only when its row could not be created', async () => {
		const databaseError = new Error('database write failed');
		jest.spyOn(database.active.get('uploads'), 'create').mockRejectedValueOnce(databaseError);

		const failure = await send(rid, file(), undefined, server, user).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(UploadNotSavedError);
		expect(failure).toHaveProperty('cause', databaseError);
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('does not report a row left by an earlier upload as never saved when reusing it fails', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const databaseError = new Error('database write failed');
		jest.spyOn(mockRows.get(uploadPath)!, 'update').mockRejectedValueOnce(databaseError);
		jest.spyOn(database.active.get('uploads'), 'create').mockRejectedValueOnce(databaseError);

		await expect(send(rid, file(), undefined, server, user)).rejects.toBe(databaseError);
	});
});
