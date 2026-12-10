import fs from 'fs';
import path from 'path';

import { sendFileMessageV2 } from '~/lib/methods/sendFileMessage/sendFileMessageV2';
import { cancelUpload, getUploadPath, isUploadActive } from '~/lib/methods/sendFileMessage/utils';

type Attempt = 'A' | 'B';
type ConfirmOutcome = 'ok' | 'failed' | 'lost';
type UploadRow = {
	id: string;
	path: string;
	error: boolean;
	progress: number;
	fileId: string | null;
	tmid?: string;
	syncStatus: string;
	database: unknown;
	update: (change: (row: UploadRow) => void) => Promise<void>;
	destroyPermanently: () => Promise<void>;
};
type PendingSend = { resolve: (response: unknown) => void; reject: (error: unknown) => void; attempt: Attempt };

const mockRun = {
	attempt: 'A' as Attempt,
	owner: 'A' as Attempt,
	rows: new Map<string, UploadRow>(),
	rowGen: 0,
	posted: new Set<string>(),
	arrived: new Set<string>(),
	waiters: [] as { fileId: string; resolve: (isSent: boolean) => void }[],
	sends: [] as PendingSend[],
	confirmOutcomes: [] as ConfirmOutcome[],
	steps: [] as Record<string, unknown>[],
	lastAction: 'send',
	record: (_action?: string, _params?: unknown[]) => {}
};

const rid = 'room-id';
const server = 'https://server';
const user = { id: 'user-id', token: 'token' };
const picked = 'file:///tmp/pic.jpg';
const uploadPath = getUploadPath(picked, rid);
const fileInfo = () => ({ rid, path: picked, name: 'pic.jpg', type: 'image/jpeg', size: 1 }) as any;

const snapshot = () => {
	const row = mockRun.rows.get(uploadPath);
	return {
		queue: isUploadActive(picked, rid) ? mockRun.owner : 'none',
		rowGen: mockRun.rowGen,
		rowLive: !!row,
		rowError: row?.error ?? false,
		rowFileId: row?.fileId ?? 'none',
		posted: [...mockRun.posted],
		arrived: [...mockRun.arrived],
		lastAction: mockRun.lastAction
	};
};

mockRun.record = (action?: string, params?: unknown[]) => {
	if (action) {
		mockRun.steps.push({ action, ...(params ? { params } : {}), state: snapshot() });
		return;
	}
	const { queue: _releasedInTheSameModelStep, ...state } = snapshot();
	mockRun.steps.push({ state });
};

jest.mock('~/lib/methods/sendFileMessage/fileMessage', () => ({
	hasFileMessage: jest.fn((_db: unknown, { fileId }: { fileId: string }) => Promise.resolve(mockRun.arrived.has(fileId))),
	waitForFileMessage: jest.fn((_db: unknown, { fileId }: { fileId?: string | null }) => {
		if (!fileId) {
			return Promise.resolve(false);
		}
		if (mockRun.arrived.has(fileId)) {
			return Promise.resolve(true);
		}
		return new Promise<boolean>(resolve => mockRun.waiters.push({ fileId, resolve }));
	})
}));
jest.mock('~/lib/methods/videoThumbnail', () => ({ loadVideoThumbnail: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/sendFileMessage/seedSentMediaCache', () => ({
	startSeedingSentMediaCache: () => ({ place: () => Promise.resolve(null), discard: () => Promise.resolve() })
}));
jest.mock('react-native', () => ({ Alert: { alert: jest.fn() }, Platform: { OS: 'ios' } }));
jest.mock('~/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@nozbe/watermelondb/RawRecord', () => ({ sanitizedRaw: (raw: unknown) => raw }));
jest.mock('expo-file-system/legacy', () => ({ cacheDirectory: 'file://cache/', copyAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/encryption', () => ({
	Encryption: {
		encryptFile: jest.fn((_rid: string, file: unknown) =>
			Promise.resolve({ file, getContent: undefined, fileContent: undefined })
		)
	}
}));
jest.mock('~/lib/store/auxStore', () => ({ store: { getState: () => ({ server: { server: 'https://server' } }) } }));
jest.mock('~/lib/methods/helpers/fetch', () => ({
	__esModule: true,
	default: jest.fn((url: string) => {
		const outcome = mockRun.confirmOutcomes.shift() ?? 'ok';
		const fileId = url.split('/').pop() as string;
		if (outcome !== 'failed') {
			mockRun.posted.add(fileId);
		}
		const action = { ok: 'ConfirmSucceeds', failed: 'ConfirmFails', lost: 'ConfirmAnswerLost' }[outcome];
		mockRun.record(action, [mockRun.attempt]);
		if (outcome === 'lost') {
			return Promise.reject(new Error('Network request failed'));
		}
		return Promise.resolve({ ok: outcome === 'ok', status: outcome === 'ok' ? 200 : 500 });
	})
}));
jest.mock('~/lib/methods/helpers/fileUpload', () => ({
	__esModule: true,
	default: class {
		private pending?: PendingSend;

		send() {
			return new Promise((resolve, reject) => {
				this.pending = { resolve, reject, attempt: mockRun.attempt };
				mockRun.sends.push(this.pending);
			});
		}

		cancel() {
			const { pending } = this;
			if (pending) {
				queueMicrotask(() => {
					mockRun.record('UploadFails', [pending.attempt]);
					pending.reject(new Error('Upload Cancelled'));
				});
			}
		}
	}
}));
jest.mock('~/lib/database', () => {
	const uploadsDatabase: Record<string, unknown> = { adapter: { dbName: 'server.db' } };
	const createRow = (id: string, fields: Partial<UploadRow>): UploadRow => {
		const row: UploadRow = {
			id,
			path: '',
			error: false,
			progress: 0,
			fileId: null,
			...fields,
			syncStatus: 'synced',
			database: uploadsDatabase,
			update: async change => {
				if (row.syncStatus === 'deleted') {
					throw new Error('Not allowed to change deleted record');
				}
				const changed = new Set<string>();
				const draft = new Proxy(row, {
					set: (target, key, value) => {
						changed.add(String(key));
						return Reflect.set(target, key, value);
					}
				});
				change(draft);
				if (changed.has('ts')) {
					mockRun.record('ResetRecord', [mockRun.attempt]);
				} else if (changed.has('fileId')) {
					mockRun.record('SaveUploadedFile', [mockRun.attempt]);
				} else if (changed.has('error')) {
					mockRun.record();
				}
			},
			destroyPermanently: async () => {
				row.syncStatus = 'deleted';
				mockRun.rows.delete(id);
				mockRun.record();
			}
		};
		return row;
	};
	const uploads = {
		schema: {},
		find: async (id: string) => {
			const row = mockRun.rows.get(id);
			mockRun.record('LookUpRecord', [mockRun.attempt]);
			if (!row) {
				throw new Error(`Record uploads#${id} not found`);
			}
			return row;
		},
		create: async (build: (row: UploadRow & { _raw?: { id: string } }) => void) => {
			const draft = createRow('', {}) as UploadRow & { _raw?: { id: string } };
			build(draft);
			const row = createRow(draft._raw!.id, { path: draft.path, tmid: draft.tmid });
			mockRun.rows.set(row.id, row);
			mockRun.rowGen += 1;
			mockRun.record('InsertRecord', [mockRun.attempt]);
			return row;
		}
	};
	Object.assign(uploadsDatabase, { get: () => uploads, write: (work: () => Promise<unknown>) => work() });
	return { __esModule: true, default: { active: uploadsDatabase } };
});

const flush = async () => {
	for (let i = 0; i < 5; i += 1) {
		await new Promise(resolve => setImmediate(resolve));
	}
};

const startSend = (attempt: Attempt, isRetry = false) => {
	mockRun.attempt = attempt;
	mockRun.lastAction = isRetry ? 'retry' : 'send';
	const sending = sendFileMessageV2(rid, fileInfo(), undefined, server, user, isRetry);
	mockRun.owner = attempt;
	if (attempt === 'A') {
		mockRun.steps = [{ state: snapshot() }];
	} else {
		mockRun.record(isRetry ? 'TapRetry' : 'SendSameFileAgain');
	}
	return sending.catch(() => undefined);
};

const answerUpload = (fileId: string | null) => {
	const pending = mockRun.sends.shift()!;
	if (fileId) {
		mockRun.record('UploadSucceeds', [pending.attempt]);
		pending.resolve({ file: { _id: fileId, url: `/file-upload/${fileId}/pic.jpg` } });
		return;
	}
	mockRun.record('UploadFails', [pending.attempt]);
	pending.reject({ status: 500 });
};

const messageArrives = (fileId: string) => {
	mockRun.arrived.add(fileId);
	mockRun.record('MessageArrives', [fileId]);
	mockRun.waiters.filter(waiter => waiter.fileId === fileId).forEach(waiter => waiter.resolve(true));
	mockRun.waiters = mockRun.waiters.filter(waiter => waiter.fileId !== fileId);
};

const waitsTimeOut = () => {
	mockRun.waiters.forEach(waiter => waiter.resolve(false));
	mockRun.waiters = [];
};

const tapCancel = () => {
	const row = mockRun.rows.get(uploadPath)!;
	mockRun.lastAction = 'cancel';
	const cancelling = cancelUpload(row as any, rid);
	mockRun.record('TapCancel');
	return cancelling;
};

const traceDir = process.env.UPLOAD_LIFECYCLE_TRACE_DIR;

const writeTrace = (name: string) => {
	if (!traceDir) {
		return;
	}
	fs.writeFileSync(path.join(traceDir, `${name}.jsonl`), `${mockRun.steps.map(step => JSON.stringify(step)).join('\n')}\n`);
};

beforeEach(() => {
	Object.assign(mockRun, {
		attempt: 'A',
		owner: 'A',
		rows: new Map(),
		rowGen: 0,
		posted: new Set(),
		arrived: new Set(),
		waiters: [],
		sends: [],
		confirmOutcomes: [],
		steps: [],
		lastAction: 'send'
	});
});

describe('upload lifecycle recorded for everystate conform', () => {
	it('sent: upload, confirm, message arrives, Temp upload message goes away', async () => {
		const sending = startSend('A');
		await flush();
		answerUpload('f1');
		await flush();
		await sending;
		messageArrives('f1');
		await flush();
		expect(mockRun.rows.has(uploadPath)).toBe(false);
		expect(isUploadActive(picked, rid)).toBe(false);
		writeTrace('sent');
	});

	it('failed: the upload fails and the Temp upload message shows Try again', async () => {
		const sending = startSend('A');
		await flush();
		answerUpload(null);
		await sending;
		await flush();
		expect(mockRun.rows.get(uploadPath)?.error).toBe(true);
		writeTrace('failed');
	});

	it('retried: a failed upload is sent again with Try again', async () => {
		const first = startSend('A');
		await flush();
		answerUpload(null);
		await first;
		await flush();
		const retry = startSend('B', true);
		await flush();
		answerUpload('f2');
		await flush();
		await retry;
		messageArrives('f2');
		await flush();
		expect(mockRun.rows.has(uploadPath)).toBe(false);
		expect([...mockRun.posted]).toEqual(['f2']);
		writeTrace('retried');
	});

	it('answer lost: confirm posts but its answer is lost, then the message arrives late', async () => {
		mockRun.confirmOutcomes.push('lost');
		const sending = startSend('A');
		await flush();
		answerUpload('f1');
		await flush();
		waitsTimeOut();
		await sending;
		await flush();
		expect(mockRun.rows.get(uploadPath)?.error).toBe(true);
		messageArrives('f1');
		await flush();
		const retry = startSend('B', true);
		await retry;
		await flush();
		expect(mockRun.rows.has(uploadPath)).toBe(false);
		expect([...mockRun.posted]).toEqual(['f1']);
		writeTrace('answer-lost');
	});

	it('cancelled: Cancel during the upload removes the Temp upload message', async () => {
		const sending = startSend('A');
		await flush();
		await tapCancel();
		await sending;
		await flush();
		expect(mockRun.rows.has(uploadPath)).toBe(false);
		expect(isUploadActive(picked, rid)).toBe(false);
		writeTrace('cancelled');
	});

	it('removed old row: Remove on a failed row while the same file is sent again leaves the new send running', async () => {
		const first = startSend('A');
		await flush();
		answerUpload(null);
		await first;
		await flush();
		const again = startSend('B');
		await tapCancel();
		await flush();
		expect(isUploadActive(picked, rid)).toBe(true);
		answerUpload('f2');
		await flush();
		await again;
		messageArrives('f2');
		await flush();
		expect(mockRun.rows.has(uploadPath)).toBe(false);
		expect([...mockRun.posted]).toEqual(['f2']);
		writeTrace('removed-old-row');
	});
});
