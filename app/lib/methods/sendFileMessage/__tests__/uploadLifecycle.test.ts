import { Alert } from 'react-native';
import { copyAsync } from 'expo-file-system/legacy';

import { sendFileMessage } from '../sendFileMessage';
import { sendFileMessageV2 } from '../sendFileMessageV2';
import { cancelUpload, getUploadPath, isUploadActive, settleInactiveUploads } from '../utils';
import { hasFileMessage, waitForFileMessage } from '../fileMessage';
import { startSeedingSentMediaCache } from '../seedSentMediaCache';
import fetch from '../../helpers/fetch';
import { Encryption } from '~/lib/encryption';
import log from '../../helpers/log';
import database from '~/lib/database';
import { loadVideoThumbnail } from '../../videoThumbnail';

type UploadRow = {
	id: string;
	path: string;
	error: boolean;
	progress: number;
	fileId?: string | null;
	cachedFileUri?: string | null;
	tmid?: string;
	syncStatus: string;
	database: unknown;
	update: (change: (row: UploadRow) => void) => Promise<void>;
	destroyPermanently: () => Promise<void>;
};

type PendingSend = { resolve: (response: unknown) => void; reject: (error: unknown) => void };

const mockRows = new Map<string, UploadRow>();
const mockSends: PendingSend[] = [];
const mockCancelledSends: PendingSend[] = [];
const mockLookups: { pending?: Promise<void> } = {};
const mockWrites: { pending?: Promise<void> } = {};
const mockWritesToDeletedRows: string[] = [];
const mockFailures = { nextUpdate: undefined as Error | undefined };
const mockWorkspace = { server: 'https://server' };

type MockDatabaseModule = { mockSwitchTo: (other: unknown) => void; mockReopen: () => void };

jest.mock('../fileMessage', () => ({
	hasFileMessage: jest.fn(() => Promise.resolve(false)),
	waitForFileMessage: jest.fn(() => Promise.resolve(false))
}));
jest.mock('../../videoThumbnail', () => ({ loadVideoThumbnail: jest.fn(() => Promise.resolve()) }));
const mockSeed = { place: jest.fn(), discard: jest.fn() };
jest.mock('../seedSentMediaCache', () => ({ startSeedingSentMediaCache: jest.fn(() => mockSeed) }));
jest.mock('react-native', () => ({ Alert: { alert: jest.fn() }, Platform: { OS: 'ios' } }));
jest.mock('~/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('../../helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../helpers/fetch', () => ({
	__esModule: true,
	default: jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }))
}));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file://cache/', copyAsync: jest.fn(() => Promise.resolve()) }));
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

		send() {
			return new Promise((resolve, reject) => {
				this.pending = { resolve, reject };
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

jest.mock('~/lib/store/auxStore', () => ({ store: { getState: () => ({ server: { server: mockWorkspace.server } }) } }));
jest.mock('~/lib/database', () => {
	const openUploadsDatabase = (rows: Map<string, UploadRow>) => {
		const uploadsDatabase: Record<string, unknown> = { adapter: { dbName: 'server.db' } };
		const createRow = (id: string, fields: Partial<UploadRow> = {}): UploadRow => {
			const row: UploadRow = {
				id,
				path: '',
				error: false,
				progress: 0,
				...fields,
				syncStatus: 'synced',
				database: uploadsDatabase,
				update: async change => {
					if (row.syncStatus === 'deleted') {
						mockWritesToDeletedRows.push(id);
						throw new Error('Not allowed to change deleted record');
					}
					const failure = mockFailures.nextUpdate;
					if (failure) {
						mockFailures.nextUpdate = undefined;
						throw failure;
					}
					change(row);
				},
				destroyPermanently: async () => {
					if (row.syncStatus === 'deleted') {
						mockWritesToDeletedRows.push(id);
						throw new Error('Not allowed to change deleted record');
					}
					row.syncStatus = 'deleted';
					instance.rows.delete(id);
				}
			};
			return row;
		};
		const instance = { rows, uploadsDatabase, createRow };
		const uploads = {
			schema: {},
			find: async (id: string) => {
				await mockLookups.pending;
				const row = instance.rows.get(id);
				if (!row) {
					throw new Error(`Record uploads#${id} not found`);
				}
				return row;
			},
			create: async (build: (row: UploadRow & { _raw?: { id: string } }) => void) => {
				const draft: UploadRow & { _raw?: { id: string } } = createRow('');
				build(draft);
				const row = createRow(draft._raw!.id, { path: draft.path, tmid: draft.tmid });
				instance.rows.set(row.id, row);
				return row;
			}
		};
		let runningWrite: Promise<unknown> | null = null;
		Object.assign(uploadsDatabase, {
			get: () => uploads,
			write: async (work: () => Promise<unknown>) => {
				while (runningWrite) {
					await runningWrite.catch(() => undefined);
				}
				const write = (async () => {
					await mockWrites.pending;
					return work();
				})();
				runningWrite = write;
				try {
					return await write;
				} finally {
					if (runningWrite === write) {
						runningWrite = null;
					}
				}
			}
		});
		return instance;
	};
	let opened = openUploadsDatabase(mockRows);
	let active: unknown = opened.uploadsDatabase;
	return {
		__esModule: true,
		default: {
			get active() {
				return active;
			},
			mockSwitchTo: (other: unknown) => {
				active = other;
			},
			mockReopen: () => {
				const previous = opened;
				previous.rows = new Map(mockRows);
				mockRows.clear();
				opened = openUploadsDatabase(mockRows);
				previous.rows.forEach((row, id) => {
					const { path, error, progress, fileId, cachedFileUri, tmid } = row;
					mockRows.set(id, opened.createRow(id, { path, error, progress, fileId, cachedFileUri, tmid }));
				});
				active = opened.uploadsDatabase;
			}
		}
	};
});

const rid = 'room-id';
const server = 'https://server';
const user = { id: 'user-id', token: 'token' };
const file = () => ({ rid, path: 'file:///tmp/pic.jpg', name: 'pic.jpg', type: 'image/jpeg', size: 1 }) as any;
const uploadPath = getUploadPath('file:///tmp/pic.jpg', rid);

const flush = () => new Promise(resolve => setImmediate(resolve));

const latestSend = () => mockSends[mockSends.length - 1];

const hold = (gate: { pending?: Promise<void> }) => {
	let release = () => {};
	gate.pending = new Promise<void>(resolve => {
		release = resolve;
	});
	return () => {
		gate.pending = undefined;
		release();
	};
};

const holdLookups = () => hold(mockLookups);

const holdWrites = () => hold(mockWrites);

const videoFile = () => ({ ...file(), path: '/tmp/clip.mp4', name: 'clip.mp4', type: 'video/mp4' });
const videoUploadPath = getUploadPath('/tmp/clip.mp4', rid);

const holdThumbnail = () => {
	let finishThumbnail = () => {};
	(loadVideoThumbnail as jest.Mock).mockImplementationOnce(
		() =>
			new Promise<void>(resolve => {
				finishThumbnail = resolve;
			})
	);
	return () => finishThumbnail();
};

const holdShownCheck = () => {
	let answerShownCheck = (_isShown: boolean) => {};
	(hasFileMessage as jest.Mock).mockImplementationOnce(
		() =>
			new Promise<boolean>(resolve => {
				answerShownCheck = resolve;
			})
	);
	return (isShown: boolean) => answerShownCheck(isShown);
};

const otherWorkspaceDatabase = {
	adapter: { dbName: 'other-server.db' },
	get: () => {
		throw new Error('another workspace');
	},
	write: () => Promise.reject(new Error('another workspace'))
};

const databaseModule = database as unknown as MockDatabaseModule;

const switchToOtherWorkspace = () => {
	mockWorkspace.server = 'https://other-server';
	databaseModule.mockSwitchTo(otherWorkspaceDatabase);
};

const switchBackToUploadWorkspace = () => {
	mockWorkspace.server = server;
	databaseModule.mockReopen();
};

beforeEach(() => {
	mockWorkspace.server = server;
	databaseModule.mockReopen();
	mockLookups.pending = undefined;
	mockWrites.pending = undefined;
	mockWritesToDeletedRows.length = 0;
	mockFailures.nextUpdate = undefined;
	(log as jest.Mock).mockClear();
	mockRows.clear();
	mockSends.length = 0;
	mockCancelledSends.length = 0;
	(Alert.alert as jest.Mock).mockClear();
	(fetch as jest.Mock).mockReset().mockImplementation(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
	mockSeed.place.mockReset().mockResolvedValue(null);
	mockSeed.discard.mockReset().mockResolvedValue(undefined);
	(startSeedingSentMediaCache as jest.Mock).mockClear();
	(hasFileMessage as jest.Mock).mockReset().mockResolvedValue(false);
	(waitForFileMessage as jest.Mock).mockReset().mockResolvedValue(false);
	(loadVideoThumbnail as jest.Mock).mockReset().mockResolvedValue(undefined);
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
		await flush();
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
		await flush();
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

	it('does not send a file whose upload was cancelled while it was being prepared', async () => {
		const sharedPath = 'content://media/pic.jpg';
		let finishCopy = () => {};
		(copyAsync as jest.Mock).mockImplementationOnce(
			() =>
				new Promise<void>(resolve => {
					finishCopy = resolve;
				})
		);
		const sent = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(getUploadPath(sharedPath, rid)) as any, rid);
		finishCopy();

		await expect(sent).resolves.toBeUndefined();
		expect(mockSends).toHaveLength(0);
		expect(mockRows.has(getUploadPath(sharedPath, rid))).toBe(false);
	});

	it('finishes sending once the server accepts the file, and removes the row when its message arrives', async () => {
		let deliverMessage: (arrived: boolean) => void = () => {};
		(waitForFileMessage as jest.Mock).mockImplementationOnce(
			() =>
				new Promise<boolean>(resolve => {
					deliverMessage = resolve;
				})
		);
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);

		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(true);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(true);

		deliverMessage(true);
		await flush();
		expect(mockRows.has(uploadPath)).toBe(false);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);
	});

	it('makes the video thumbnail before showing the upload, so the upload and its sent message show it at once', async () => {
		const video = videoFile();
		const finishThumbnail = holdThumbnail();
		const sent = send(rid, video, undefined, server, user);
		await flush();
		expect(loadVideoThumbnail).toHaveBeenCalledWith('file:///tmp/clip.mp4', expect.any(Function));
		expect(mockRows.has(videoUploadPath)).toBe(false);

		finishThumbnail();
		await flush();
		expect(mockRows.has(videoUploadPath)).toBe(true);
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
	});

	it('sends a video whose thumbnail cannot be made', async () => {
		(loadVideoThumbnail as jest.Mock).mockRejectedValueOnce(new Error('no frame'));
		const sent = send(rid, { ...file(), path: '/tmp/clip.mp4', type: 'video/mp4' }, undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
	});

	it('does not make a thumbnail for a video type the app cannot play', async () => {
		const sent = send(rid, { ...file(), path: '/tmp/clip.webm', type: 'video/webm' }, undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await sent;
		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});

	it('does not make a thumbnail for an image', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await sent;
		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});

	it('keeps an upload whose file is still being prepared from being marked failed', async () => {
		const sharedPath = 'content://media/pic.jpg';
		let finishCopy = () => {};
		(copyAsync as jest.Mock).mockImplementationOnce(
			() =>
				new Promise<void>(resolve => {
					finishCopy = resolve;
				})
		);
		const sent = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		const row = mockRows.get(getUploadPath(sharedPath, rid));
		await settleInactiveUploads([{ ...row, path: sharedPath } as any], rid);
		expect(row?.error).toBe(false);

		finishCopy();
		await flush();
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
	});

	it('ignores Try again while the same upload is still running', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });

		const retry = send(rid, file(), undefined, server, user, true);
		const secondTap = send(rid, file(), undefined, server, user, true);
		await expect(secondTap).resolves.toBeUndefined();
		await flush();
		expect(mockSends).toHaveLength(2);
		expect(Alert.alert).not.toHaveBeenCalled();

		latestSend().resolve(acceptedResponse);
		await expect(retry).resolves.toBeUndefined();
	});

	it('removes a failed upload on Try again when its sent message is already stored, without sending it again', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 500 });
		await expect(first).rejects.toEqual({ status: 500 });
		mockRows.get(uploadPath)!.fileId = 'file-id';
		(hasFileMessage as jest.Mock).mockResolvedValueOnce(true);

		await expect(send(rid, file(), undefined, server, user, true)).resolves.toBeUndefined();

		expect(hasFileMessage).toHaveBeenCalledWith(expect.anything(), { rid, fileId: 'file-id' });
		expect(mockSends).toHaveLength(1);
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('sends the file again when the message of its failed upload was posted after all', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 500 });
		await expect(first).rejects.toEqual({ status: 500 });
		const failedRow = mockRows.get(uploadPath)!;
		failedRow.fileId = 'file-id';
		(hasFileMessage as jest.Mock).mockResolvedValueOnce(true);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(mockSends).toHaveLength(2);
		expect(failedRow.syncStatus).toBe('deleted');
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		expect(Alert.alert).not.toHaveBeenCalled();

		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('keeps a new send of the same video running when its old failed row is removed while the thumbnail is being made', async () => {
		const video = videoFile();
		const first = send(rid, video, undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const finishThumbnail = holdThumbnail();

		const second = send(rid, video, undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(videoUploadPath) as any, rid);
		finishThumbnail();
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(videoUploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(log).not.toHaveBeenCalled();
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('keeps the row of a new send that found it before Remove was tapped on it', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const failedRow = mockRows.get(uploadPath)!;
		failedRow.fileId = 'old-file-id';
		const answerShownCheck = holdShownCheck();

		const second = send(rid, file(), undefined, server, user);
		await flush();
		const removing = cancelUpload(failedRow as any, rid);
		answerShownCheck(false);
		await removing;
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('keeps the row of a new send that took over the old failed row while Remove was being written', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const failedRow = mockRows.get(uploadPath);

		const releaseWrites = holdWrites();
		const second = send(rid, file(), undefined, server, user);
		await flush();
		const removing = cancelUpload(failedRow as any, rid);
		releaseWrites();
		await removing;
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
	});

	it('gives a new send its own row when the old failed row is removed after switching workspace and back', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		mockRows.get(uploadPath)!.fileId = 'old-file-id';
		const answerShownCheck = holdShownCheck();

		const second = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		answerShownCheck(false);
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().reject({ status: 500 });
		await expect(second).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
	});

	it('does nothing on Try again when the row is removed while its video thumbnail is being made', async () => {
		const video = videoFile();
		const first = send(rid, video, undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const finishThumbnail = holdThumbnail();

		const retry = send(rid, video, undefined, server, user, true);
		await flush();
		await cancelUpload(mockRows.get(videoUploadPath) as any, rid);
		finishThumbnail();

		await expect(retry).resolves.toBeUndefined();
		expect(mockSends).toHaveLength(1);
		expect(mockRows.has(videoUploadPath)).toBe(false);
	});

	it('cancels the upload that owns the row', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();

		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		mockCancelledSends[0].reject(new Error('Upload Cancelled'));

		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);
	});

	it('sends the same file again while Remove is still deleting its row', async () => {
		send(rid, file(), undefined, server, user);
		await flush();

		const releaseWrites = holdWrites();
		const removing = cancelUpload(mockRows.get(uploadPath) as any, rid);
		const second = send(rid, file(), undefined, server, user);
		await flush();
		releaseWrites();
		await removing;
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('creates the row in the workspace the upload started in', async () => {
		const releaseLookup = holdLookups();
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		releaseLookup();
		await flush();

		expect(mockRows.get(uploadPath)?.error).toBe(false);
		expect(mockSends).toHaveLength(1);
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('creates the row of a video in the workspace it was sent from when switching workspace while its thumbnail is being made', async () => {
		const finishThumbnail = holdThumbnail();
		const sent = send(rid, videoFile(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		finishThumbnail();
		await flush();

		expect(mockRows.get(videoUploadPath)?.error).toBe(false);
		expect(mockSends).toHaveLength(1);
		latestSend().reject({ status: 500 });
		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(videoUploadPath)?.error).toBe(true);
	});

	it('marks the row failed where the room sees it after switching workspace and back during the upload', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('marks the row failed when the upload fails while switching back, before its workspace database reopens', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		mockWorkspace.server = server;
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('waits for the message in its own workspace while switching back, before its workspace database reopens', async () => {
		(waitForFileMessage as jest.Mock).mockResolvedValueOnce(false);
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		mockWorkspace.server = server;
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		const [waitedDatabase] = (waitForFileMessage as jest.Mock).mock.calls.at(-1);
		expect(waitedDatabase.adapter).toEqual({ dbName: 'server.db' });
	});

	it('marks the row failed where the room sees it while the store already names the next workspace', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		mockWorkspace.server = 'https://next-server';
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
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
});

describe('sendFileMessageV2 confirm step', () => {
	it('starts caching the picked file while its bytes upload, and places the copy only once the server answers', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();

		expect(startSeedingSentMediaCache).toHaveBeenCalledTimes(1);
		expect(mockSeed.place).not.toHaveBeenCalled();

		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });
		await expect(sent).resolves.toBeUndefined();
		expect(mockSeed.place).toHaveBeenCalledTimes(1);
	});

	it('discards the cache copy of an upload the server rejects', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });

		await expect(sent).rejects.toEqual({ status: 403 });
		expect(mockSeed.place).not.toHaveBeenCalled();
		expect(mockSeed.discard).toHaveBeenCalledTimes(1);
	});

	it('discards the cache copy of an upload cancelled while its bytes upload', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(mockSeed.place).not.toHaveBeenCalled();
		expect(mockSeed.discard).toHaveBeenCalledTimes(1);
	});

	it('does not cache the file on servers below 6.10, where the message exists before the upload answers', async () => {
		const sent = sendFileMessage(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({});

		await expect(sent).resolves.toBeUndefined();
		expect(startSeedingSentMediaCache).not.toHaveBeenCalled();
	});

	it('stores the uploaded file id and the cached copy before confirming', async () => {
		mockSeed.place.mockResolvedValueOnce('file:///documents/file-id/pic.jpg');
		let recordAtConfirm: Partial<UploadRow> | undefined;
		(fetch as jest.Mock).mockImplementationOnce(() => {
			const row = mockRows.get(uploadPath);
			recordAtConfirm = { fileId: row?.fileId, cachedFileUri: row?.cachedFileUri };
			return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
		});
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });
		await expect(sent).resolves.toBeUndefined();

		expect(recordAtConfirm).toEqual({ fileId: 'file-id', cachedFileUri: 'file:///documents/file-id/pic.jpg' });
		expect(startSeedingSentMediaCache).toHaveBeenCalledWith({ fileInfo: expect.objectContaining({ path: file().path }), server });
		expect(mockSeed.place).toHaveBeenCalledWith({ fileUrl: '/file-upload/file-id/pic.jpg', user });
		expect(waitForFileMessage).toHaveBeenLastCalledWith(expect.anything(), { rid, tmid: undefined, fileId: 'file-id' });
	});

	it('does not confirm a file whose upload was cancelled once its bytes were sent', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(fetch).not.toHaveBeenCalled();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('removes the row instead of failing it when the confirmation errors but the message arrives', async () => {
		(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
		(waitForFileMessage as jest.Mock).mockResolvedValueOnce(true);
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('confirms the upload and settles its row after switching workspace while the file was uploading', async () => {
		mockSeed.place.mockResolvedValueOnce('file:///documents/file-id/pic.jpg');
		let recordAtConfirm: Partial<UploadRow> | undefined;
		(fetch as jest.Mock).mockImplementationOnce(() => {
			const row = mockRows.get(uploadPath);
			recordAtConfirm = { fileId: row?.fileId, cachedFileUri: row?.cachedFileUri };
			return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
		});
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });

		await expect(sent).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledWith(`${server}/api/v1/rooms.mediaConfirm/${rid}/file-id`, expect.anything());
		expect(recordAtConfirm).toEqual({ fileId: 'file-id', cachedFileUri: 'file:///documents/file-id/pic.jpg' });
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('marks the row failed in its own workspace when the confirmation fails after switching workspace', async () => {
		(fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).rejects.toThrow('rooms.mediaConfirm failed with status 500');
		expect(mockRows.get(uploadPath)?.error).toBe(true);
	});

	it('marks the row failed when encryption throws before the upload starts', async () => {
		const encryptionError = new Error('Room encryption key is not available');
		(Encryption.encryptFile as jest.Mock).mockRejectedValueOnce(encryptionError);

		await expect(sendFileMessageV2(rid, file(), undefined, server, user)).rejects.toBe(encryptionError);
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(mockSends).toHaveLength(0);
	});

	it('does not cache an encrypted file before confirming it', async () => {
		(Encryption.encryptFile as jest.Mock).mockImplementationOnce((_rid: string, picked: unknown) =>
			Promise.resolve({ file: picked, getContent: undefined, fileContent: { algorithm: 'rc.v1.aes-sha2', ciphertext: 'secret' } })
		);
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });

		await expect(sent).resolves.toBeUndefined();
		expect(startSeedingSentMediaCache).not.toHaveBeenCalled();
		expect(waitForFileMessage).toHaveBeenLastCalledWith(expect.anything(), { rid, tmid: undefined, fileId: 'file-id' });
	});

	it.each([
		['never arrives', false],
		['arrives', true]
	])(
		'settles quietly when the upload is cancelled while waiting for the message of a failed confirmation that %s',
		async (_arrival, messageArrives) => {
			(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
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
			const sent = sendFileMessageV2(rid, file(), undefined, server, user);
			await flush();
			latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
			await waiting;
			await cancelUpload(mockRows.get(uploadPath) as any, rid);
			finishWaiting(messageArrives);

			await expect(sent).resolves.toBeUndefined();
			expect(mockRows.has(uploadPath)).toBe(false);
			expect(log).not.toHaveBeenCalled();
			expect(mockWritesToDeletedRows).toEqual([]);
		}
	);

	it('does not save the uploaded file on a row cancelled while the file was being cached', async () => {
		let finishCaching: (cachedFileUri: string | null) => void = () => {};
		const caching = new Promise<void>(startCaching => {
			mockSeed.place.mockImplementationOnce(
				() =>
					new Promise<string | null>(resolve => {
						finishCaching = resolve;
						startCaching();
					})
			);
		});
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
		await caching;
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		finishCaching('file:///documents/file-id/pic.jpg');

		await expect(sent).resolves.toBeUndefined();
		expect(mockWritesToDeletedRows).toEqual([]);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('saves the file and removes the row where the room sees it after switching workspace and back', async () => {
		let recordAtConfirm: Partial<UploadRow> | undefined;
		(fetch as jest.Mock).mockImplementationOnce(() => {
			recordAtConfirm = { fileId: mockRows.get(uploadPath)?.fileId };
			return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
		});
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		await flush();
		expect(recordAtConfirm).toEqual({ fileId: 'file-id' });
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('marks the confirmation failure where the room sees it after switching workspace and back', async () => {
		(fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).rejects.toThrow('rooms.mediaConfirm failed with status 500');
		expect(mockRows.get(uploadPath)).toMatchObject({ fileId: 'file-id', error: true });
	});

	it('looks for a thread reply in its thread', async () => {
		(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
		(waitForFileMessage as jest.Mock).mockResolvedValueOnce(true);
		const sent = sendFileMessageV2(rid, file(), 'thread-id', server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(waitForFileMessage).toHaveBeenCalledWith(expect.anything(), { rid, tmid: 'thread-id', fileId: 'file-id' });
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('still confirms the upload when saving its file id locally fails', async () => {
		mockFailures.nextUpdate = new Error('disk full');
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledWith(`${server}/api/v1/rooms.mediaConfirm/${rid}/file-id`, expect.anything());
		expect(log).toHaveBeenCalledWith(new Error('disk full'));
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('keeps the row of a new send when a cancelled upload finishes waiting for its message after switching workspace and back', async () => {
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
		const first = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
		await waiting;
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		const second = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		expect(mockRows.has(uploadPath)).toBe(true);

		finishWaiting(false);
		await expect(first).resolves.toBeUndefined();
		expect(mockRows.get(uploadPath)?.syncStatus).toBe('synced');

		latestSend().resolve({ file: { _id: 'file-id-2', url: '/file' } });
		await expect(second).resolves.toBeUndefined();
	});

	it('does not post the file again on Try again tapped while Remove is still deleting a row whose message arrived late', async () => {
		(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
		const first = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
		await expect(first).rejects.toThrow('Network request failed');
		expect(mockRows.get(uploadPath)).toMatchObject({ error: true, fileId: 'file-id' });
		(hasFileMessage as jest.Mock).mockResolvedValue(true);

		const releaseLookups = holdLookups();
		const releaseWrites = holdWrites();
		const removing = cancelUpload(mockRows.get(uploadPath) as any, rid);
		const retry = sendFileMessageV2(rid, file(), undefined, server, user, true);
		await flush();
		releaseWrites();
		await removing;
		releaseLookups();
		await flush();

		expect(mockSends).toHaveLength(1);
		await expect(retry).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('marks the row failed when the server rejects the media confirmation', async () => {
		(fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).rejects.toThrow('rooms.mediaConfirm failed with status 500');
		expect(mockRows.get(uploadPath)?.error).toBe(true);
	});
});
