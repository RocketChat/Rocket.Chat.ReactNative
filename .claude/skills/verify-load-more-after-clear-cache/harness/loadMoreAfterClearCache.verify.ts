import fs from 'fs';
import path from 'path';
import { buildQueryDescription } from '@nozbe/watermelondb/QueryDescription';
import encodeMatcher from '@nozbe/watermelondb/observation/encodeMatcher';

import updateMessages from '../../../../app/lib/methods/updateMessages';
import { generateLoadMoreId } from '../../../../app/lib/methods/helpers/generateLoadMoreId';
import { MessageTypeLoad } from '../../../../app/lib/constants/messageTypeLoad';

jest.mock('../../../../app/lib/database/services/Subscription', () => ({
	getSubscriptionByRoomId: (rid: string) => Promise.resolve({ id: rid })
}));

jest.mock('../../../../app/lib/encryption', () => ({
	Encryption: { decryptMessages: (messages: unknown[]) => Promise.resolve(messages) }
}));

jest.mock('@nozbe/watermelondb/RawRecord', () => ({
	sanitizedRaw: (raw: unknown) => raw
}));

jest.mock('../../../../app/lib/methods/helpers/buildMessage', () => ({
	__esModule: true,
	default: (message: unknown) => message
}));

jest.mock('../../../../app/lib/methods/helpers/protectedFunction', () => ({
	__esModule: true,
	default:
		(fn: (...args: unknown[]) => unknown) =>
		(...args: unknown[]) =>
			fn(...args)
}));

jest.mock('../../../../app/lib/database', () => ({
	__esModule: true,
	default: {
		get active() {
			return (globalThis as unknown as { verifyDatabase: unknown }).verifyDatabase;
		}
	}
}));

type Request = 'r1' | 'r2';
type Writer = Request | 'reset' | 'resync' | 'other';
type Answer = 'page' | 'emptyNextChunk';
type Stage = 'idle' | 'fetching' | 'queued' | 'wrote' | 'skipped' | 'aborted';

interface StoredMessage {
	id: string;
	t?: string;
	subscription: { id: string };
	prepareDestroyPermanently: () => PreparedChange;
	prepareUpdate: (apply: (message: StoredMessage) => void) => PreparedChange;
}

type PreparedChange =
	| { kind: 'destroy'; id: string }
	| { kind: 'create'; message: StoredMessage }
	| { kind: 'update'; id: string };

interface QueuedWrite {
	writer: Writer;
	work: () => Promise<unknown>;
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
}

const rid = 'room';
const anchorMessageId = 'm0';
const loaderId = generateLoadMoreId(anchorMessageId);

const storeMessage = (id: string, t?: string): StoredMessage => {
	const message: StoredMessage = {
		id,
		t,
		subscription: { id: rid },
		prepareDestroyPermanently: () => ({ kind: 'destroy', id }),
		prepareUpdate: apply => {
			apply(message);
			return { kind: 'update', id };
		}
	};
	return message;
};

const createWorld = () => {
	const messages = new Map<string, StoredMessage>();
	const writeQueue: QueuedWrite[] = [];
	const stage: Record<Request, Stage> = { r1: 'idle', r2: 'idle' };
	const answer: Record<Request, Answer> = { r1: 'page', r2: 'page' };
	const observations: object[] = [];
	let loaderRemovals = 0;
	let nextWriter: Writer = 'other';

	messages.set(anchorMessageId, storeMessage(anchorMessageId));
	messages.set(loaderId, storeMessage(loaderId, MessageTypeLoad.MORE));

	const applyBatch = (changes: (PreparedChange | null)[]) => {
		changes.forEach(change => {
			if (!change) {
				return;
			}
			if (change.kind === 'destroy') {
				if (change.id === loaderId && messages.has(loaderId)) {
					loaderRemovals += 1;
				}
				messages.delete(change.id);
			}
			if (change.kind === 'create') {
				messages.set(change.message.id, change.message);
			}
		});
		return Promise.resolve();
	};

	const messagesCollection = {
		schema: {},
		query: (...clauses: Parameters<typeof buildQueryDescription>[0]) => {
			const matches = encodeMatcher(buildQueryDescription(clauses));
			return {
				fetch: () => Promise.resolve([...messages.values()].filter(message => matches(message)))
			};
		},
		prepareCreate: (build: (draft: Record<string, unknown>) => void): PreparedChange => {
			const draft: Record<string, unknown> = { subscription: {} };
			build(draft);
			const { id } = draft._raw as { id: string };
			return { kind: 'create', message: storeMessage(id, draft.t as string | undefined) };
		}
	};
	const emptyCollection = {
		schema: {},
		query: () => ({ fetch: () => Promise.resolve([]) }),
		prepareCreate: () => null
	};

	const unsafeResetDatabase = () => {
		writeQueue.splice(0).forEach(queued => {
			if (queued.writer === 'r1' || queued.writer === 'r2') {
				stage[queued.writer] = 'aborted';
			}
			queued.reject(new Error('aborted by unsafeResetDatabase'));
		});
		messages.clear();
		loaderRemovals = 0;
		return Promise.resolve();
	};

	(globalThis as unknown as { verifyDatabase: unknown }).verifyDatabase = {
		get: (table: string) => (table === 'messages' ? messagesCollection : emptyCollection),
		write: (work: () => Promise<unknown>) =>
			new Promise((resolve, reject) => {
				writeQueue.push({ writer: nextWriter, work, resolve, reject });
			}),
		batch: (changes: (PreparedChange | null)[]) => applyBatch(changes),
		unsafeResetDatabase
	};

	const observe = (action?: string, params?: unknown[]) => {
		const state = {
			loaderStored: messages.has(loaderId),
			loaderRemovals,
			queue: writeQueue.map(queued => queued.writer),
			stage: { ...stage },
			answer: { ...answer }
		};
		observations.push({ ...(action && { action }), ...(params && { params }), state });
	};

	const settle = () => new Promise(resolve => setImmediate(resolve));

	const queueWrite = async (writer: Writer, call: () => Promise<unknown>) => {
		nextWriter = writer;
		call().catch(() => undefined);
		await settle();
	};

	const runNextWrite = async () => {
		const queued = writeQueue.shift();
		if (!queued) {
			throw new Error('no write is queued');
		}
		try {
			const written = await queued.work();
			queued.resolve(written);
			return written;
		} catch (error) {
			queued.reject(error as Error);
			return undefined;
		}
	};

	const loaderItems: Partial<Record<Request, StoredMessage>> = {};

	observe();

	return {
		historyRequested: (request: Request) => {
			const loaderItem = messages.get(loaderId);
			if (!loaderItem) {
				throw new Error('the saga starts a history request only when getMessageById finds the row');
			}
			loaderItems[request] = loaderItem;
			stage[request] = 'fetching';
			observe('HistoryRequested', [request]);
		},
		serverAnswers: async (request: Request, page: Answer) => {
			answer[request] = page;
			stage[request] = 'queued';
			const loaderItem = loaderItems[request] as StoredMessage;
			await queueWrite(request, () =>
				page === 'page'
					? updateMessages({
							rid,
							update: [{ _id: 'p1', rid } as never, { _id: 'p2', rid } as never],
							loaderItem: loaderItem as never
						})
					: updateMessages({ rid, update: [], remove: [{ _id: loaderItem.id }] })
			);
			observe('ServerAnswers', [request, page]);
		},
		clearCacheStarts: async () => {
			nextWriter = 'reset';
			const database = (
				globalThis as unknown as { verifyDatabase: { write: (work: () => Promise<unknown>) => Promise<unknown> } }
			).verifyDatabase;
			database.write(() => unsafeResetDatabase()).catch(() => undefined);
			await settle();
			observe('ClearCacheStarts');
		},
		otherWriteQueued: async () => {
			await queueWrite('other', () => updateMessages({ rid, update: [{ _id: anchorMessageId, rid, msg: 'edited' } as never] }));
			observe('OtherWriteQueued');
		},
		roomResyncQueued: async (recreatesLoader: boolean) => {
			const newest = [{ _id: anchorMessageId, rid } as never];
			const loaderRow = { _id: loaderId, rid, t: MessageTypeLoad.MORE } as never;
			await queueWrite('resync', () => updateMessages({ rid, update: recreatesLoader ? [...newest, loaderRow] : newest }));
			observe('RoomResyncQueued');
		},
		unsafeResetDatabase: async () => {
			await runNextWrite();
			observe('UnsafeResetDatabase');
		},
		roomResyncWrites: async (recreatesLoader: boolean) => {
			await runNextWrite();
			observe('RoomResyncWrites', [recreatesLoader]);
		},
		otherWriteRuns: async () => {
			await runNextWrite();
			observe('OtherWriteRuns');
		},
		updateMessages: async (request: Request) => {
			const written = await runNextWrite();
			stage[request] = typeof written === 'number' && written > 0 ? 'wrote' : 'skipped';
			observe('UpdateMessages', [request]);
		},
		storedMessageIds: () => [...messages.keys()].sort(),
		observations
	};
};

type World = ReturnType<typeof createWorld>;

const traceDir = process.env.VERIFY_TRACE_DIR;

const record = (name: string, world: World) => {
	if (traceDir) {
		fs.writeFileSync(
			path.join(traceDir, `${name}.jsonl`),
			`${world.observations.map(line => JSON.stringify(line)).join('\n')}\n`
		);
	}
};

describe('load more after Clear cache, recorded against the model', () => {
	it('page: the history request writes its page and destroys the row', async () => {
		const world = createWorld();
		world.historyRequested('r1');
		await world.serverAnswers('r1', 'page');
		await world.updateMessages('r1');
		expect(world.storedMessageIds()).toEqual(['m0', 'p1', 'p2']);
		record('page', world);
	});

	it('double-request: the second request for the same row writes nothing', async () => {
		const world = createWorld();
		world.historyRequested('r1');
		world.historyRequested('r2');
		await world.serverAnswers('r1', 'page');
		await world.serverAnswers('r2', 'emptyNextChunk');
		await world.updateMessages('r1');
		expect(world.storedMessageIds()).toEqual(['m0', 'p1', 'p2']);
		await world.updateMessages('r2');
		expect(world.storedMessageIds()).toEqual(['m0', 'p1', 'p2']);
		record('double-request', world);
	});

	it('reset-then-answer: a request that answers after Clear cache writes nothing', async () => {
		const world = createWorld();
		world.historyRequested('r1');
		await world.clearCacheStarts();
		await world.unsafeResetDatabase();
		await world.serverAnswers('r1', 'page');
		expect(world.storedMessageIds()).toEqual([]);
		await world.updateMessages('r1');
		expect(world.storedMessageIds()).toEqual([]);
		record('reset-then-answer', world);
	});

	it('reset-aborts-queued: the reset aborts a queued write, and a resync stores the row again', async () => {
		const world = createWorld();
		world.historyRequested('r1');
		world.historyRequested('r2');
		await world.clearCacheStarts();
		await world.serverAnswers('r1', 'page');
		await world.unsafeResetDatabase();
		await world.roomResyncQueued(true);
		await world.roomResyncWrites(true);
		await world.serverAnswers('r2', 'page');
		expect(world.storedMessageIds()).toEqual([loaderId, 'm0']);
		await world.updateMessages('r2');
		expect(world.storedMessageIds()).toEqual(['m0', 'p1', 'p2']);
		record('reset-aborts-queued', world);
	});

	it('other-write: a stream write destroys the row first, and the request writes nothing', async () => {
		const world = createWorld();
		world.historyRequested('r1');
		await world.otherWriteQueued();
		await world.serverAnswers('r1', 'page');
		await world.otherWriteRuns();
		expect(world.storedMessageIds()).toEqual(['m0']);
		await world.updateMessages('r1');
		expect(world.storedMessageIds()).toEqual(['m0']);
		record('other-write', world);
	});
});
