import { Alert } from 'react-native';

import { hasFileMessage, waitForFileMessage } from '../fileMessage';
import { startSeedingSentMediaCache } from '../seedSentMediaCache';
import fetch from '../../helpers/fetch';
import log from '../../helpers/log';
import { loadVideoThumbnail } from '../../videoThumbnail';

export type UploadRow = {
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
type Gate = { pending?: Promise<void> };
type UploadsDatabase = ReturnType<typeof mockOpenUploadsDatabase>;

export const mockRows = new Map<string, UploadRow>();
export const mockSends: PendingSend[] = [];
export const mockCancelledSends: PendingSend[] = [];
const mockLookups: Gate = {};
const mockWrites: Gate = {};
export const mockWritesToDeletedRows: string[] = [];
export const mockFailures = { nextUpdate: undefined as Error | undefined };
export const mockWorkspace = { server: 'https://server' };
export const mockSeed = { place: jest.fn(), discard: jest.fn() };

const mockOpenUploadsDatabase = (rows: Map<string, UploadRow>) => {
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

const mockDatabases: { opened?: UploadsDatabase; active?: unknown } = {};

const reopenUploadWorkspaceDatabase = () => {
	const previous = mockDatabases.opened;
	if (previous) {
		previous.rows = new Map(mockRows);
	}
	mockRows.clear();
	const opened = mockOpenUploadsDatabase(mockRows);
	previous?.rows.forEach((row, id) => {
		const { path, error, progress, fileId, cachedFileUri, tmid } = row;
		mockRows.set(id, opened.createRow(id, { path, error, progress, fileId, cachedFileUri, tmid }));
	});
	mockDatabases.opened = opened;
	mockDatabases.active = opened.uploadsDatabase;
};

jest.mock('../fileMessage', () => ({
	hasFileMessage: jest.fn(() => Promise.resolve(false)),
	waitForFileMessage: jest.fn(() => Promise.resolve(false))
}));
jest.mock('../../videoThumbnail', () => ({ loadVideoThumbnail: jest.fn(() => Promise.resolve()) }));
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
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		get active() {
			return mockDatabases.active;
		}
	}
}));

export const rid = 'room-id';
export const server = 'https://server';
export const user = { id: 'user-id', token: 'token' };
export const file = () => ({ rid, path: 'file:///tmp/pic.jpg', name: 'pic.jpg', type: 'image/jpeg', size: 1 }) as any;
export const videoFile = () => ({ ...file(), path: '/tmp/clip.mp4', name: 'clip.mp4', type: 'video/mp4' });

export const flush = () => new Promise(resolve => setImmediate(resolve));

export const latestSend = () => mockSends[mockSends.length - 1];

const hold = (gate: Gate) => {
	let release = () => {};
	gate.pending = new Promise<void>(resolve => {
		release = resolve;
	});
	return () => {
		gate.pending = undefined;
		release();
	};
};

export const holdLookups = () => hold(mockLookups);

export const holdWrites = () => hold(mockWrites);

export const holdNextCall = <TAnswer>(mock: jest.Mock) => {
	let answerCall = (_answer: TAnswer) => {};
	const started = new Promise<void>(markStarted => {
		mock.mockImplementationOnce(
			() =>
				new Promise<TAnswer>(resolve => {
					answerCall = resolve;
					markStarted();
				})
		);
	});
	return { answer: (answer: TAnswer) => answerCall(answer), started };
};

const otherWorkspaceDatabase = {
	adapter: { dbName: 'other-server.db' },
	get: () => {
		throw new Error('another workspace');
	},
	write: () => Promise.reject(new Error('another workspace'))
};

export const switchToOtherWorkspace = () => {
	mockWorkspace.server = 'https://other-server';
	mockDatabases.active = otherWorkspaceDatabase;
};

export const switchBackToUploadWorkspace = () => {
	mockWorkspace.server = server;
	reopenUploadWorkspaceDatabase();
};

export const resetUploadLifecycle = () => {
	switchBackToUploadWorkspace();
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
};
