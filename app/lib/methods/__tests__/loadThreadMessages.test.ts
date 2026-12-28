import {
	subscribeThreadLoaded,
	areOlderThreadMessagesMissing,
	loadOlderThreadMessages,
	loadThreadMessages,
	loadThreadMessagesUntil,
	releaseUnretainedThreadPagination,
	retainThreadPagination
} from '../loadThreadMessages';
import { type IReaction } from '~/definitions/IReaction';
import database from '../../database';
import { getThreadById } from '../../database/services/Thread';
import { getThreadMessageById } from '../../database/services/ThreadMessage';
import { Encryption } from '../../encryption';
import { getSingleMessage, getThreadMessages } from '../../services/restApi';
import { store as reduxStore } from '../../store/auxStore';
import buildMessage from '../helpers/buildMessage';
import log from '../helpers/log';

jest.mock('../../services/restApi', () => ({
	getSingleMessage: jest.fn(),
	getThreadMessages: jest.fn()
}));

jest.mock('../../store/auxStore', () => ({
	store: { getState: jest.fn(() => ({ server: { version: '8.7.0' } })) }
}));

jest.mock('../../database', () => ({
	__esModule: true,
	default: { active: {} }
}));

jest.mock('../../database/services/ThreadMessage', () => ({
	getThreadMessageById: jest.fn()
}));

jest.mock('../../database/services/Thread', () => ({
	getThreadById: jest.fn()
}));

jest.mock('../../encryption', () => ({
	Encryption: { decryptMessages: jest.fn((messages: any) => Promise.resolve(messages)) }
}));

jest.mock('../helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('../helpers/buildMessage', () => ({
	__esModule: true,
	default: jest.fn((message: any) => message)
}));

jest.mock('../helpers/protectedFunction', () => ({
	__esModule: true,
	default:
		(fn: (...args: any[]) => unknown) =>
		(...args: any[]) =>
			fn(...args)
}));

jest.mock('@nozbe/watermelondb/RawRecord', () => ({
	sanitizedRaw: jest.fn((raw: any) => raw)
}));

const mockedGetThreadMessages = getThreadMessages as jest.Mock;
const mockedGetSingleMessage = getSingleMessage as jest.Mock;
const mockedGetState = reduxStore.getState as jest.Mock;
const mockedGetThreadById = getThreadById as jest.MockedFunction<typeof getThreadById>;
const mockedGetThreadMessageById = getThreadMessageById as jest.Mock;
const mockedBuildMessage = buildMessage as jest.MockedFunction<typeof buildMessage>;
const mockedDecryptMessages = Encryption.decryptMessages as jest.Mock;
const mockedLog = log as jest.Mock;

const TMID = 'PARENT_ID';
const RID = 'ROOM_ID';

interface IParentFixture {
	_id: string;
	rid: string;
	msg: string;
	tlm: Date;
	tcount: number;
	_updatedAt: Date;
	reactions: Partial<IReaction>[];
}

const buildParent = (updatedAt: Date, reactions: Partial<IReaction>[]): IParentFixture => ({
	_id: TMID,
	rid: RID,
	msg: 'parent',
	tlm: new Date(),
	tcount: 1,
	_updatedAt: updatedAt,
	reactions
});

let batched: any[] = [];
let threadsCreated: any[] = [];
let threadMessagesCollection: any;
let threadsCollection: any;
let threadMessageRecords: any[] = [];

const setThreadMessageRecords = (records: any[]): void => {
	threadMessageRecords = records;
};

const setupDatabase = (): void => {
	batched = [];
	threadsCreated = [];
	threadMessageRecords = [];
	threadsCollection = {
		schema: {},
		prepareCreate: jest.fn((fn: any) => {
			const record: any = {};
			fn(record);
			threadsCreated.push(record);
			return record;
		})
	};
	threadMessagesCollection = {
		schema: {},
		query: jest.fn(() => ({ fetch: jest.fn(() => Promise.resolve(threadMessageRecords)) })),
		prepareCreate: jest.fn((fn: any) => {
			const record: any = {};
			fn(record);
			return record;
		})
	};
	(database as any).active = {
		get: jest.fn((table: string) => (table === 'threads' ? threadsCollection : threadMessagesCollection)),
		write: jest.fn((fn: any) => fn()),
		batch: jest.fn((records: any[]) => {
			batched = records;
		})
	};
};

const makeLocalThreadMessage = ({ id, updatedAt, attachments }: { id: string; updatedAt: Date; attachments?: any[] }): any => {
	const record: any = { id, _updatedAt: updatedAt };
	if (attachments !== undefined) {
		record.attachments = attachments;
	}
	record.prepareUpdate = jest.fn((fn: any) => {
		fn(record);
		return record;
	});
	return record;
};

const mockThread = (messages: any[]) => {
	const replies = messages.filter(m => m._id !== TMID);
	mockedGetThreadMessages.mockResolvedValue({
		messages: replies,
		total: replies.length,
		threadParent: messages.find(m => m._id === TMID) ?? null
	});
};

beforeEach(() => {
	mockedGetSingleMessage.mockResolvedValue({ success: false });
});

const dbWrite = (): jest.Mock => (database as any).active.write as jest.Mock;
const dbBatch = (): jest.Mock => (database as any).active.batch as jest.Mock;

describe('saving thread messages', () => {
	const OLD = new Date('2026-01-01T00:00:00.000Z');
	const NEW = new Date('2026-01-02T00:00:00.000Z');

	const reply = (id: string, updatedAt: Date, extra: Record<string, unknown> = {}): any => ({
		_id: id,
		rid: RID,
		tmid: TMID,
		msg: `msg-${id}`,
		_updatedAt: updatedAt,
		attachments: [{ image_url: `/file/${id}.png` }],
		...extra
	});

	beforeEach(() => {
		jest.clearAllMocks();
		setupDatabase();
		setThreadMessageRecords([]);
		mockedGetThreadById.mockResolvedValue(null);
		mockedBuildMessage.mockImplementation((message: any) => message);
		mockedDecryptMessages.mockImplementation((messages: any) => Promise.resolve(messages));
	});

	it('creates the threads record from the parent returned by getThreadMessages', async () => {
		const parent = buildParent(new Date('2026-01-02'), [{ emoji: ':thumbsup:', usernames: ['rocket.cat'] }]);
		mockThread([parent, reply('REPLY_ID', NEW)]);
		mockedGetThreadById.mockResolvedValue(null);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(threadsCreated).toHaveLength(1);
		expect(threadsCreated[0].reactions).toEqual(parent.reactions);
		expect(threadsCreated[0].subscription).toBeUndefined();
		expect(batched).toContain(threadsCreated[0]);
	});

	it('points the created threads record at the room subscription', async () => {
		const parent = { ...buildParent(new Date('2026-01-02'), []), subscription: { id: 'OLD_SUB_ID' } };
		mockThread([parent, reply('REPLY_ID', NEW)]);
		mockedGetThreadById.mockResolvedValue(null);

		await loadThreadMessages({ tmid: TMID, rid: 'OTHER_ROOM_ID' });

		expect(threadsCollection.prepareCreate).toHaveBeenCalledTimes(1);
		expect(threadsCreated).toHaveLength(1);
		expect(threadsCreated[0].subscription.id).toBe('OTHER_ROOM_ID');
		expect(threadsCreated[0]._raw).toEqual({ id: TMID });
		expect(batched).toContain(threadsCreated[0]);
	});

	it('updates a stale threads record so newer reactions reach the UI', async () => {
		const parent = buildParent(new Date('2026-01-02'), [{ emoji: ':thumbsup:', usernames: ['rocket.cat'] }]);
		mockThread([parent, reply('REPLY_ID', NEW)]);

		const updated: any = {};
		const threadRecord = {
			id: TMID,
			_updatedAt: new Date('2026-01-01'),
			prepareUpdate: jest.fn((fn: any) => {
				fn(updated);
				return updated;
			})
		};
		mockedGetThreadById.mockResolvedValue(threadRecord as any);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(threadRecord.prepareUpdate).toHaveBeenCalled();
		expect(updated.reactions).toEqual(parent.reactions);
		expect(batched).toContain(updated);
	});

	it('leaves an up-to-date threads record untouched', async () => {
		mockThread([buildParent(new Date('2026-01-01'), []), reply('REPLY_ID', NEW)]);

		const threadRecord = { id: TMID, _updatedAt: new Date('2026-01-01'), prepareUpdate: jest.fn() };
		mockedGetThreadById.mockResolvedValue(threadRecord as any);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(threadRecord.prepareUpdate).not.toHaveBeenCalled();
		expect(threadsCreated).toHaveLength(0);
	});

	it('leaves a newer threads record untouched and still writes the replies', async () => {
		mockThread([buildParent(new Date('2026-01-01'), []), reply('REPLY_ID', NEW)]);

		const threadRecord = { id: TMID, _updatedAt: new Date('2026-01-02'), prepareUpdate: jest.fn() };
		mockedGetThreadById.mockResolvedValue(threadRecord as any);

		await expect(loadThreadMessages({ tmid: TMID, rid: RID })).resolves.toBeUndefined();

		expect(threadRecord.prepareUpdate).not.toHaveBeenCalled();
		expect(threadsCollection.prepareCreate).not.toHaveBeenCalled();
		expect(batched).toHaveLength(1);
		expect(batched[0]._id).toBe('REPLY_ID');
	});

	it('does not write the parent into thread_messages', async () => {
		mockThread([buildParent(new Date('2026-01-02'), []), reply('REPLY_ID', NEW)]);
		mockedGetThreadById.mockResolvedValue(null);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		const threadMessageRecords = batched.filter(r => !threadsCreated.includes(r));
		expect(threadMessageRecords).toHaveLength(1);
		expect(threadMessageRecords[0]._id).toBe('REPLY_ID');
	});

	it('decrypts the thread parent before saving it', async () => {
		const parent = buildParent(new Date('2026-01-02'), []);
		mockThread([parent, reply('REPLY_ID', NEW)]);
		mockedGetThreadById.mockResolvedValue(null);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(Encryption.decryptMessages).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ _id: TMID })]));
	});

	it('batches the thread upsert together with message creates and updates in one write', async () => {
		const parent = buildParent(new Date('2026-01-03'), [{ emoji: ':thumbsup:', usernames: ['rocket.cat'] }]);
		const updated: any = {};
		const threadRecord = {
			id: TMID,
			_updatedAt: new Date('2026-01-02'),
			prepareUpdate: jest.fn((fn: any) => {
				fn(updated);
				return updated;
			})
		};
		mockedGetThreadById.mockResolvedValue(threadRecord as any);

		const localReply = makeLocalThreadMessage({ id: 'R1', updatedAt: new Date('2026-01-01') });
		localReply.msg = 'old';
		setThreadMessageRecords([localReply]);
		mockThread([parent, reply('R1', NEW, { msg: 'new' }), reply('R2', NEW)]);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(mockedGetThreadById).toHaveBeenCalledWith(TMID);
		expect(database.active.get as jest.Mock).toHaveBeenCalledWith('threads');
		expect(threadRecord.prepareUpdate).toHaveBeenCalledTimes(1);
		expect(updated.reactions).toEqual(parent.reactions);
		expect(localReply.msg).toBe('new');
		expect(dbWrite()).toHaveBeenCalledTimes(1);
		expect(dbBatch()).toHaveBeenCalledTimes(1);
		const batchArg = dbBatch().mock.calls[0][0];
		expect(batchArg).toHaveLength(3);
		expect(batchArg[0]).toBe(updated);
		expect(batchArg).toContain(updated);
		expect(batchArg).toContain(localReply);
		expect(batchArg).toEqual(expect.arrayContaining([expect.objectContaining({ _id: 'R2' })]));
	});

	it('logs and still resolves when the threads lookup fails', async () => {
		mockThread([buildParent(new Date('2026-01-02'), []), reply('REPLY_ID', NEW)]);
		const lookupError = new Error('threads lookup boom');
		mockedGetThreadById.mockRejectedValue(lookupError);

		await expect(loadThreadMessages({ tmid: TMID, rid: RID })).resolves.toBeUndefined();

		expect(mockedLog).toHaveBeenCalledWith(lookupError);
		expect(dbBatch()).not.toHaveBeenCalled();
	});

	it('logs and still resolves when preparing the threads create fails', async () => {
		mockThread([buildParent(new Date('2026-01-02'), []), reply('REPLY_ID', NEW)]);
		mockedGetThreadById.mockResolvedValue(null);
		const createError = new Error('threads create boom');
		threadsCollection.prepareCreate.mockImplementationOnce(() => {
			throw createError;
		});

		await expect(loadThreadMessages({ tmid: TMID, rid: RID })).resolves.toBeUndefined();

		expect(mockedLog).toHaveBeenCalledWith(createError);
		expect(dbBatch()).not.toHaveBeenCalled();
	});

	it('logs and still resolves when preparing the threads update fails', async () => {
		mockThread([buildParent(new Date('2026-01-02'), []), reply('REPLY_ID', NEW)]);
		const updateError = new Error('threads update boom');
		mockedGetThreadById.mockResolvedValue({
			id: TMID,
			_updatedAt: new Date('2026-01-01'),
			prepareUpdate: jest.fn(() => {
				throw updateError;
			})
		} as any);

		await expect(loadThreadMessages({ tmid: TMID, rid: RID })).resolves.toBeUndefined();

		expect(mockedLog).toHaveBeenCalledWith(updateError);
		expect(dbBatch()).not.toHaveBeenCalled();
	});

	it('does not touch the threads collection when the server returns no parent', async () => {
		mockThread([reply('REPLY_ID', NEW)]);
		mockedGetThreadById.mockResolvedValue(null);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		const getMock = database.active.get as jest.Mock;
		expect(getMock).toHaveBeenCalledWith('thread_messages');
		expect(getMock).not.toHaveBeenCalledWith('threads');
		expect(mockedGetThreadById).not.toHaveBeenCalled();
	});

	it('updates a stale threads record when local _updatedAt is a timestamp number', async () => {
		const parent = buildParent(new Date('2026-01-02T00:00:00.000Z'), [{ emoji: ':thumbsup:', usernames: ['rocket.cat'] }]);
		mockThread([parent, reply('REPLY_ID', NEW)]);

		const updated: any = {};
		const threadRecord = {
			id: TMID,
			_updatedAt: new Date('2026-01-01T00:00:00.000Z').getTime(),
			prepareUpdate: jest.fn((fn: any) => {
				fn(updated);
				return updated;
			})
		};
		mockedGetThreadById.mockResolvedValue(threadRecord as any);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(threadRecord.prepareUpdate).toHaveBeenCalledTimes(1);
		expect(updated.reactions).toEqual(parent.reactions);
		expect(batched).toContain(updated);
	});

	it('updates a stale threads record when local _updatedAt is an ISO string', async () => {
		mockThread([buildParent(new Date('2026-01-02T00:00:00.000Z'), []), reply('REPLY_ID', NEW)]);

		const threadRecord = { id: TMID, _updatedAt: '2026-01-01T00:00:00.000Z', prepareUpdate: jest.fn() };
		mockedGetThreadById.mockResolvedValue(threadRecord as any);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(threadRecord.prepareUpdate).toHaveBeenCalledTimes(1);
		expect(threadsCreated).toHaveLength(0);
	});

	it('updates a stale threads record from a thread parent whose _updatedAt is an ISO string', async () => {
		mockThread([{ ...buildParent(new Date(), []), _updatedAt: '2026-01-02T00:00:00.000Z' }, reply('REPLY_ID', NEW)]);
		const threadRecord = { id: TMID, _updatedAt: new Date('2026-01-01T00:00:00.000Z'), prepareUpdate: jest.fn() };
		mockedGetThreadById.mockResolvedValue(threadRecord as any);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(threadRecord.prepareUpdate).toHaveBeenCalledTimes(1);
	});

	it('logs and still resolves when getting the threads collection fails', async () => {
		mockThread([buildParent(new Date('2026-01-02'), []), reply('REPLY_ID', NEW)]);
		mockedGetThreadById.mockResolvedValue(null);
		const getError = new Error('threads get boom');
		(database.active.get as jest.Mock).mockImplementation((table: string) => {
			if (table === 'threads') {
				throw getError;
			}
			return threadMessagesCollection;
		});

		await expect(loadThreadMessages({ tmid: TMID, rid: RID })).resolves.toBeUndefined();

		expect(mockedLog).toHaveBeenCalledWith(getError);
		expect(dbBatch()).not.toHaveBeenCalled();
	});

	it('resolves without decrypting or batching when the page request fails', async () => {
		mockedGetThreadMessages.mockRejectedValue(new Error('boom'));

		await expect(loadThreadMessages({ tmid: TMID, rid: RID })).resolves.toBeUndefined();

		expect(mockedDecryptMessages).not.toHaveBeenCalled();
		expect(dbBatch()).not.toHaveBeenCalled();
	});

	it('resolves undefined on empty data without decrypting or batching', async () => {
		mockThread([]);

		const result = await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(result).toBeUndefined();
		expect(mockedDecryptMessages).not.toHaveBeenCalled();
		expect(dbBatch()).not.toHaveBeenCalled();
	});

	it('creates thread_messages absent locally (dedupe _id === id) with rid=tmid', async () => {
		setThreadMessageRecords([makeLocalThreadMessage({ id: 'R1', updatedAt: NEW })]);
		mockThread([reply('R1', NEW), reply('R2', NEW)]);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(threadMessagesCollection.prepareCreate).toHaveBeenCalledTimes(1);
		const created = batched.find((r: any) => r._id === 'R2');
		expect(created).toBeDefined();
		expect(created.rid).toBe(TMID);
		expect(created._raw).toEqual({ id: 'R2' });
		expect(batched.some((r: any) => r._id === 'R1' && r._raw)).toBe(false);
	});

	it('stores an edited description on a stale record without losing the downloaded file', async () => {
		const local = makeLocalThreadMessage({
			id: 'R1',
			updatedAt: OLD,
			attachments: [{ audio_url: '/file/a.mp3', title_link: 'file:///a.mp3', description: 'old' }]
		});
		local.msg = 'old';
		setThreadMessageRecords([local]);
		mockThread([
			reply('R1', NEW, {
				msg: 'new',
				attachments: [{ audio_url: '/file/a.mp3', title_link: '/file/a.mp3', description: 'new' }]
			})
		]);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(local.prepareUpdate).toHaveBeenCalledTimes(1);
		expect(local.msg).toBe('new');
		expect(local.attachments).toEqual([{ audio_url: '/file/a.mp3', title_link: 'file:///a.mp3', description: 'new' }]);
		expect(batched).toContain(local);
	});

	it('stores the edited description of a file attachment, which has no media url', async () => {
		const local = makeLocalThreadMessage({
			id: 'R1',
			updatedAt: OLD,
			attachments: [{ title_link: '/file/a.pdf', description: 'old' }]
		});
		setThreadMessageRecords([local]);
		const attachments = [{ title_link: '/file/a.pdf', description: 'new' }];
		mockThread([reply('R1', NEW, { attachments })]);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(local.attachments).toEqual(attachments);
	});

	it('stores an edited description on the thread parent without losing the downloaded file', async () => {
		const storedParent = makeLocalThreadMessage({
			id: TMID,
			updatedAt: OLD,
			attachments: [{ image_url: '/file/p.png', title_link: 'file:///p.png', description: 'old' }]
		});
		mockedGetThreadById.mockResolvedValue(storedParent);
		mockThread([
			{
				...buildParent(NEW, []),
				attachments: [{ image_url: '/file/p.png', title_link: '/file/p.png', description: 'new' }]
			}
		]);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(storedParent.attachments).toEqual([{ image_url: '/file/p.png', title_link: 'file:///p.png', description: 'new' }]);
	});

	it('updates stale records from thread messages whose _updatedAt is an ISO string', async () => {
		const local = makeLocalThreadMessage({ id: 'R1', updatedAt: OLD });
		setThreadMessageRecords([local]);
		mockThread([reply('R1', NEW, { _updatedAt: NEW.toISOString(), msg: 'edited' })]);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(local.prepareUpdate).toHaveBeenCalledTimes(1);
		expect(local.msg).toBe('edited');
	});

	it('writes a full legacy response and uses the first payload when a newer duplicate qualifies it', async () => {
		const parent = buildParent(NEW, []);
		const stored = makeLocalThreadMessage({ id: 'R1', updatedAt: OLD });
		const messages = Array.from({ length: 55 }, (_, index) => reply(`R${index + 1}`, NEW));
		messages[0] = reply('R1', OLD, { msg: 'first payload' });
		mockedGetState.mockReturnValueOnce({ server: { version: '8.7.0' } });
		setThreadMessageRecords([stored]);
		mockThread([parent, ...messages, reply('R1', NEW, { msg: 'newer duplicate' })]);

		await loadThreadMessages({ tmid: TMID, rid: RID });
		await loadOlderThreadMessages({ tmid: TMID, rid: RID });

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
		expect(stored.msg).toBe('first payload');
		expect(batched.map(record => record._id)).toEqual([TMID, ...messages.slice(1).map(message => message._id), 'R1']);
		expect(areOlderThreadMessagesMissing(TMID)).toBe(false);
	});

	it('does not update records when local _updatedAt >= incoming _updatedAt', async () => {
		const newer = makeLocalThreadMessage({ id: 'R1', updatedAt: NEW });
		newer.msg = 'stored-newer';
		const equal = makeLocalThreadMessage({ id: 'R2', updatedAt: NEW });
		equal.msg = 'stored-equal';
		setThreadMessageRecords([newer, equal]);
		mockThread([reply('R1', OLD, { msg: 'stale' }), reply('R2', NEW, { msg: 'same' })]);

		await loadThreadMessages({ tmid: TMID, rid: RID });

		expect(newer.prepareUpdate).not.toHaveBeenCalled();
		expect(equal.prepareUpdate).not.toHaveBeenCalled();
		expect(threadMessagesCollection.prepareCreate).not.toHaveBeenCalled();
		expect(batched).not.toContain(newer);
		expect(batched).not.toContain(equal);
		expect(batched).toHaveLength(0);
	});

	it('logs inner DB failures and still resolves without rejecting', async () => {
		mockThread([reply('R1', NEW)]);
		const dbError = new Error('batch boom');
		dbBatch().mockRejectedValueOnce(dbError);

		await expect(loadThreadMessages({ tmid: TMID, rid: RID })).resolves.toBeUndefined();

		expect(mockedLog).toHaveBeenCalledWith(dbError);
	});
});

describe('thread message pagination', () => {
	let threadCount = 0;
	let thread: { tmid: string; rid: string };

	const tsOf = (id: string) => new Date(Date.UTC(2026, 0, 1) - Number(id.slice(1)) * 1000);
	const target = (id: string) => ({ id, ts: tsOf(id) });
	const wanted = () => true;
	const threadMessage = (id: string) => ({ _id: id, rid: RID, tmid: thread.tmid, msg: id, ts: tsOf(id), _updatedAt: new Date() });
	const page = (total: number, ...ids: string[]) => ({ messages: ids.map(threadMessage), total, threadParent: null });
	const loadFirstPage = async (total: number, ...ids: string[]) => {
		const threadParent = { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid };
		mockedGetThreadMessages.mockResolvedValueOnce({ ...page(total, ...ids), threadParent });
		await loadThreadMessages(thread);
	};
	const failNextWrite = () => dbBatch().mockRejectedValueOnce(new Error('db'));
	const flushPromises = () => new Promise(resolve => setImmediate(resolve));
	const deferPage = () => {
		let release!: (result: ReturnType<typeof page>) => void;
		mockedGetThreadMessages.mockReturnValueOnce(new Promise(resolve => (release = resolve)));
		return (total: number, ...ids: string[]) => release(page(total, ...ids));
	};
	const captureMissingOnWrite = () => {
		const captured: { missing?: boolean } = {};
		dbBatch().mockImplementationOnce(() => {
			captured.missing = areOlderThreadMessagesMissing(thread.tmid);
		});
		return captured;
	};
	let storedIds: Set<string>;

	beforeEach(() => {
		jest.clearAllMocks();
		setupDatabase();
		threadCount += 1;
		thread = { tmid: `PAGED_THREAD_${threadCount}`, rid: RID };
		mockedGetThreadMessages.mockReset();
		mockedGetThreadById.mockResolvedValue(null);
		storedIds = new Set();
		mockedGetThreadMessageById.mockImplementation((id: string) => Promise.resolve(storedIds.has(id) ? { id } : null));
		dbBatch().mockImplementation((records: any[]) => {
			batched = records;
			records.forEach(record => storedIds.add(record._id));
		});
	});

	it('loads the thread parent and only the first page when opening a thread', async () => {
		await loadFirstPage(5, 'R1', 'R2');

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
		expect(mockedGetThreadMessages).toHaveBeenCalledWith({ tmid: thread.tmid, offset: 0, count: 50 });
		expect(threadsCreated).toHaveLength(1);
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('keeps the thread messages when the first page comes without a thread parent', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1'));

		await loadThreadMessages(thread);

		expect(threadsCreated).toHaveLength(0);
		expect(batched.map((r: any) => r._id)).toEqual(['R1']);
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('fetches the thread parent with the first page when the page does not carry it', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1'));
		mockedGetSingleMessage.mockResolvedValueOnce({
			success: true,
			message: { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid }
		});

		await loadThreadMessages(thread);

		expect(mockedGetSingleMessage).toHaveBeenCalledWith(thread.tmid);
		expect(threadsCreated.map((r: any) => r._id)).toEqual([thread.tmid]);
		expect(batched.map((r: any) => r._id)).toContain('R1');
	});

	it('requests the thread parent while the first page is still loading on servers with the REST endpoint', async () => {
		mockedGetState.mockReturnValueOnce({ server: { version: '8.8.0' } });
		const releaseFirst = deferPage();
		mockedGetSingleMessage.mockResolvedValueOnce({
			success: true,
			message: { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid }
		});

		const first = loadThreadMessages(thread);
		await flushPromises();
		expect(mockedGetSingleMessage).toHaveBeenCalledWith(thread.tmid);
		releaseFirst(3, 'R1');
		await first;

		expect(threadsCreated.map((r: any) => r._id)).toEqual([thread.tmid]);
		expect(batched.map((r: any) => r._id)).toContain('R1');
	});

	it('does not request the thread parent with a later page on servers with the REST endpoint', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1')).mockResolvedValueOnce(page(3, 'R2'));
		mockedGetState.mockReturnValueOnce({ server: { version: '8.8.0' } });
		await loadThreadMessages(thread);

		await loadOlderThreadMessages(thread);

		expect(mockedGetSingleMessage).toHaveBeenCalledTimes(1);
	});

	it('does not fetch the thread parent when the page already carries it', async () => {
		await loadFirstPage(3, 'R1');

		expect(mockedGetSingleMessage).not.toHaveBeenCalled();
		expect(threadsCreated).toHaveLength(1);
	});

	it('fetches the thread parent only with the first page', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1')).mockResolvedValueOnce(page(3, 'R2'));

		await loadThreadMessages(thread);
		await loadOlderThreadMessages(thread);

		expect(mockedGetSingleMessage).toHaveBeenCalledTimes(1);
	});

	it('does not fetch the thread parent again when deleted replies rewind a later page to the start', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(4, 'R1', 'R2'));
		await loadThreadMessages(thread);
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R4')).mockResolvedValueOnce(page(2, 'R1', 'R2'));

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 0, count: 50 });
		expect(mockedGetSingleMessage).toHaveBeenCalledTimes(1);
	});

	it('requests the thread parent again with the next page when it could not be fetched with the first', async () => {
		mockedGetThreadMessages
			.mockResolvedValueOnce(page(4, 'R1'))
			.mockResolvedValueOnce(page(4, 'R2'))
			.mockResolvedValueOnce(page(4, 'R3'));
		mockedGetSingleMessage
			.mockRejectedValueOnce(new Error('429'))
			.mockResolvedValueOnce({ success: true, message: { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid } });
		await loadThreadMessages(thread);
		expect(threadsCreated).toHaveLength(0);

		await loadOlderThreadMessages(thread);
		await loadOlderThreadMessages(thread);

		expect(mockedGetSingleMessage).toHaveBeenCalledTimes(2);
		expect(threadsCreated.map((r: any) => r._id)).toEqual([thread.tmid]);
	});

	it('requests the thread parent again when the page failed after the parent was fetched', async () => {
		const parentMessage = { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid };
		[1, 2, 3].forEach(() => mockedGetState.mockReturnValueOnce({ server: { version: '8.8.0' } }));
		mockedGetThreadMessages
			.mockResolvedValueOnce(page(4, 'R1'))
			.mockRejectedValueOnce(new Error('500'))
			.mockResolvedValueOnce(page(4, 'R2'));
		mockedGetSingleMessage
			.mockRejectedValueOnce(new Error('429'))
			.mockResolvedValueOnce({ success: true, message: parentMessage })
			.mockResolvedValueOnce({ success: true, message: parentMessage });
		await loadThreadMessages(thread);
		await loadOlderThreadMessages(thread);
		expect(threadsCreated).toHaveLength(0);

		await loadOlderThreadMessages(thread);

		expect(mockedGetSingleMessage).toHaveBeenCalledTimes(3);
		expect(threadsCreated.map((r: any) => r._id)).toEqual([thread.tmid]);
	});

	it('requests the thread parent again when the page failed before the parent request finished', async () => {
		const parentMessage = { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid };
		[1, 2, 3].forEach(() => mockedGetState.mockReturnValueOnce({ server: { version: '8.8.0' } }));
		let releaseParent!: (result: unknown) => void;
		mockedGetThreadMessages
			.mockResolvedValueOnce(page(4, 'R1'))
			.mockRejectedValueOnce(new Error('500'))
			.mockResolvedValueOnce(page(4, 'R2'));
		mockedGetSingleMessage
			.mockRejectedValueOnce(new Error('429'))
			.mockReturnValueOnce(new Promise(resolve => (releaseParent = resolve)))
			.mockResolvedValueOnce({ success: true, message: parentMessage });
		await loadThreadMessages(thread);
		const failed = loadOlderThreadMessages(thread);
		await flushPromises();
		releaseParent({ success: true, message: parentMessage });
		await failed;
		expect(threadsCreated).toHaveLength(0);

		await loadOlderThreadMessages(thread);

		expect(mockedGetSingleMessage).toHaveBeenCalledTimes(3);
		expect(threadsCreated.map((r: any) => r._id)).toEqual([thread.tmid]);
	});

	it('does not reload the first page once a retry brought the thread parent with the page', async () => {
		mockedGetThreadMessages.mockRejectedValueOnce(new Error('500'));
		await loadThreadMessages(thread);
		await loadFirstPage(1, 'R1');
		mockedGetThreadMessages.mockClear();

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).not.toHaveBeenCalled();
	});

	it('reloads the first page for a fully paged thread whose parent could not be fetched', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(1, 'R1')).mockResolvedValueOnce(page(1, 'R1'));
		mockedGetSingleMessage
			.mockRejectedValueOnce(new Error('429'))
			.mockResolvedValueOnce({ success: true, message: { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid } });
		await loadThreadMessages(thread);

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 0, count: 50 });
		expect(threadsCreated.map((r: any) => r._id)).toEqual([thread.tmid]);
	});

	it('does not request the thread parent again once the first page found it missing on the server', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(1, 'R1'));
		await loadThreadMessages(thread);

		await loadOlderThreadMessages(thread);

		expect(mockedGetSingleMessage).toHaveBeenCalledTimes(1);
		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
	});

	it('saves the replies and logs when the thread parent cannot be fetched', async () => {
		const error = new Error('429');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1'));
		mockedGetSingleMessage.mockRejectedValueOnce(error);

		await loadThreadMessages(thread);

		expect(mockedLog).toHaveBeenCalledWith(error);
		expect(threadsCreated).toHaveLength(0);
		expect(batched.map((r: any) => r._id)).toEqual(['R1']);
	});

	it('saves the thread parent when the first page has no replies', async () => {
		const threadParent = { ...buildParent(new Date('2026-01-02'), []), _id: thread.tmid };
		mockedGetThreadMessages.mockResolvedValueOnce({ ...page(0), threadParent });

		await loadThreadMessages(thread);

		expect(threadsCreated.map((r: any) => r._id)).toEqual([thread.tmid]);
	});

	it('logs a failed first page and retries it on the next load of older messages', async () => {
		mockedGetThreadMessages.mockRejectedValueOnce(new Error('500'));
		await loadThreadMessages(thread);
		expect(mockedLog).toHaveBeenCalled();
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1'));

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 0, count: 50 });
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('requests the first page again when saving it failed', async () => {
		failNextWrite();
		await loadFirstPage(3, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1'));

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 0, count: 50 });
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('fetches the next page from the number of thread messages already fetched', async () => {
		await loadFirstPage(3, 'R1', 'R2');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R3'));

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 2, count: 50 });
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('requests the next page after the one in flight when older messages are asked for again', async () => {
		await loadFirstPage(3, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R2')).mockResolvedValueOnce(page(3, 'R3'));

		await Promise.all([loadOlderThreadMessages(thread), loadOlderThreadMessages(thread)]);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(3);
		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(2, { tmid: thread.tmid, offset: 1, count: 50 });
		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(3, { tmid: thread.tmid, offset: 2, count: 50 });
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('requests the first page once when opening the thread races an older load', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R1'));

		await Promise.all([loadOlderThreadMessages(thread), loadThreadMessages(thread)]);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
	});

	it('requests the next page from the reloaded count when a reload is in flight', async () => {
		await loadFirstPage(5, 'R1');
		const releaseReload = deferPage();
		mockedGetThreadMessages.mockResolvedValueOnce(page(5, 'R3'));

		const reload = loadThreadMessages(thread);
		const older = loadOlderThreadMessages(thread);
		releaseReload(5, 'R1', 'R2');
		await Promise.all([reload, older]);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(3);
		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(2, { tmid: thread.tmid, offset: 0, count: 50 });
		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 2, count: 50 });
	});

	it('does not call the server when there is nothing more to load', async () => {
		await loadFirstPage(1, 'R1');

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('keeps older thread messages missing and logs when a page request fails', async () => {
		await loadFirstPage(3, 'R1');
		mockedGetThreadMessages.mockRejectedValueOnce(new Error('boom'));

		await loadOlderThreadMessages(thread);

		expect(mockedLog).toHaveBeenCalled();
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('stops when the server returns an empty page', async () => {
		await loadFirstPage(5, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(5));

		await loadOlderThreadMessages(thread);

		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('keeps paging when the target shares the oldest fetched timestamp but is not stored yet', async () => {
		await loadFirstPage(3, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce({
			messages: [{ ...threadMessage('R1'), _id: 'TIE' }],
			total: 3,
			threadParent: null
		});

		await expect(loadThreadMessagesUntil(thread, { id: 'TIE', ts: tsOf('R1') }, wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
	});

	it('does not request another page when the target shares the oldest fetched timestamp and is stored', async () => {
		await loadFirstPage(3, 'R1');

		await expect(loadThreadMessagesUntil(thread, target('R1'), wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
	});

	it('requests the page again from an earlier offset when replies were deleted since the previous page', async () => {
		await loadFirstPage(4, 'R1', 'R2');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R4')).mockResolvedValueOnce(page(3, 'R3', 'R4'));

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(3);
		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(2, { tmid: thread.tmid, offset: 2, count: 50 });
		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(3, { tmid: thread.tmid, offset: 1, count: 50 });
		expect(storedIds.has('R3')).toBe(true);
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('does not request the first page twice when replies were deleted since it was last loaded', async () => {
		await loadFirstPage(4, 'R1', 'R2');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R2', 'R3'));

		await loadThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
	});

	it('loads older pages only until the page holding the target is fetched', async () => {
		await loadFirstPage(7, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(7, 'R2')).mockResolvedValueOnce(page(7, 'R3'));

		await expect(loadThreadMessagesUntil(thread, target('R2'), wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
	});

	it('does not call the server when the target is within the fetched pages', async () => {
		await loadFirstPage(7, 'R1', 'R2');

		await expect(loadThreadMessagesUntil(thread, target('R2'), wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
	});

	it('pages down to a stored target that is older than the fetched pages', async () => {
		await loadFirstPage(7, 'R1');
		storedIds.add('R3');
		mockedGetThreadMessages.mockResolvedValueOnce(page(7, 'R2')).mockResolvedValueOnce(page(7, 'R3'));

		await expect(loadThreadMessagesUntil(thread, target('R3'), wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(3);
	});

	it('loads every remaining page to reveal the thread parent', async () => {
		await loadFirstPage(3, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R2')).mockResolvedValueOnce(page(3, 'R3'));

		await expect(loadThreadMessagesUntil(thread, { id: thread.tmid, ts: new Date() }, wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(3);
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('reports a target deleted from the thread as unreachable', async () => {
		await loadFirstPage(2, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R2'));

		await expect(loadThreadMessagesUntil(thread, { id: 'deleted', ts: tsOf('R5') }, wanted)).resolves.toBe(false);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
	});

	it('stops paging once the jump no longer wants the target', async () => {
		await loadFirstPage(9, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(9, 'R2')).mockResolvedValueOnce(page(9, 'R3'));
		const isWanted = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);

		await expect(loadThreadMessagesUntil(thread, target('R5'), isWanted)).resolves.toBe(false);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
	});

	it('waits for the first load before loading until the target', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R1')).mockResolvedValueOnce(page(2, 'R2'));

		const first = loadThreadMessages(thread);
		await expect(loadThreadMessagesUntil(thread, target('R2'), wanted)).resolves.toBe(true);
		await first;

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 1, count: 50 });
	});

	it('loads the first page before older ones when none was loaded', async () => {
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R1')).mockResolvedValueOnce(page(2, 'R2'));

		await expect(loadThreadMessagesUntil(thread, target('R2'), wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(1, { tmid: thread.tmid, offset: 0, count: 50 });
		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(2, { tmid: thread.tmid, offset: 1, count: 50 });
	});

	it('reports the target as unreachable when the first page cannot be fetched', async () => {
		mockedGetThreadMessages.mockRejectedValue(new Error('boom'));

		await expect(loadThreadMessagesUntil(thread, target('R1'), wanted)).resolves.toBe(false);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(1);
	});

	it('retries the first page before jumping to the thread parent when it could not be fetched', async () => {
		mockedGetThreadMessages.mockRejectedValueOnce(new Error('boom'));
		await loadThreadMessages(thread);
		mockedGetThreadMessages.mockResolvedValueOnce(page(1, 'R1'));

		await expect(loadThreadMessagesUntil(thread, { id: thread.tmid, ts: new Date() }, wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
	});

	it('gives up loading until the target when a page request fails', async () => {
		await loadFirstPage(3, 'R1');
		mockedGetThreadMessages.mockRejectedValue(new Error('boom'));

		await expect(loadThreadMessagesUntil(thread, target('R3'), wanted)).resolves.toBe(false);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
	});

	it('notifies subscribers when a load finishes', async () => {
		const listener = jest.fn();
		const removeListener = subscribeThreadLoaded(listener);

		await loadFirstPage(1, 'R1');
		removeListener();
		await loadFirstPage(1, 'R1');

		expect(listener).toHaveBeenCalledTimes(1);
	});

	it('reports older thread messages missing by the time the first page is written to the database', async () => {
		const captured = captureMissingOnWrite();

		await loadFirstPage(3, 'R1');

		expect(captured.missing).toBe(true);
	});

	it('reports no older thread messages missing by the time the last page is written to the database', async () => {
		await loadFirstPage(2, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R2'));
		const captured = captureMissingOnWrite();

		await loadOlderThreadMessages(thread);

		expect(captured.missing).toBe(false);
	});

	it('requests the same page again after saving it failed', async () => {
		await loadFirstPage(3, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R2'));
		failNextWrite();
		await loadOlderThreadMessages(thread);
		mockedGetThreadMessages.mockResolvedValueOnce(page(3, 'R2'));

		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(2, { tmid: thread.tmid, offset: 1, count: 50 });
		expect(mockedGetThreadMessages).toHaveBeenNthCalledWith(3, { tmid: thread.tmid, offset: 1, count: 50 });
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('keeps no older thread messages missing when the first page is reloaded after the oldest was stored', async () => {
		await loadFirstPage(2, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R2'));
		await loadOlderThreadMessages(thread);

		await loadFirstPage(2, 'R2');

		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('keeps paging from the furthest fetched offset when the first page is reloaded', async () => {
		await loadFirstPage(4, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(4, 'R2'));
		await loadOlderThreadMessages(thread);

		await loadFirstPage(4, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(4, 'R3'));
		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 2, count: 50 });
	});

	it('does not page again for a target within the pages fetched before the first page was reloaded', async () => {
		await loadFirstPage(4, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(4, 'R2'));
		await loadOlderThreadMessages(thread);
		await loadFirstPage(4, 'R1');
		mockedGetThreadMessages.mockClear();

		await expect(loadThreadMessagesUntil(thread, target('R2'), wanted)).resolves.toBe(true);

		expect(mockedGetThreadMessages).not.toHaveBeenCalled();
	});

	it('pages again from the reloaded first page when the thread changed since it was last loaded', async () => {
		await loadFirstPage(4, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(4, 'R2'));
		await loadOlderThreadMessages(thread);

		await loadFirstPage(5, 'R0');
		mockedGetThreadMessages.mockResolvedValueOnce(page(5, 'R1'));
		await loadOlderThreadMessages(thread);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 1, count: 50 });
	});

	it('forgets the reached oldest page once the thread view closes', async () => {
		const closeView = retainThreadPagination(thread.tmid);
		await loadFirstPage(2, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R2'));
		await loadOlderThreadMessages(thread);

		closeView();
		await loadFirstPage(2, 'R1');

		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('forgets the reached oldest page of a thread no view retained once it is released', async () => {
		await loadFirstPage(2, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R2'));
		await loadOlderThreadMessages(thread);

		releaseUnretainedThreadPagination(thread.tmid);
		await loadFirstPage(2, 'R1');

		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('keeps the reached oldest page of a retained thread when the release is requested', async () => {
		retainThreadPagination(thread.tmid);
		await loadFirstPage(2, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R2'));
		await loadOlderThreadMessages(thread);

		releaseUnretainedThreadPagination(thread.tmid);
		await loadFirstPage(2, 'R1');

		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);
	});

	it('keeps the reached oldest page until the last view of the thread closes', async () => {
		const closeFirstView = retainThreadPagination(thread.tmid);
		const closeSecondView = retainThreadPagination(thread.tmid);
		await loadFirstPage(2, 'R1');
		mockedGetThreadMessages.mockResolvedValueOnce(page(2, 'R2'));
		await loadOlderThreadMessages(thread);

		closeFirstView();
		await loadFirstPage(2, 'R1');
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(false);

		closeSecondView();
		await loadFirstPage(2, 'R1');
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('does not reuse an older page left in flight by a closed thread view as the first page', async () => {
		const closeView = retainThreadPagination(thread.tmid);
		await loadFirstPage(5, 'R1');
		const releaseOlder = deferPage();
		const older = loadOlderThreadMessages(thread);
		await flushPromises();

		closeView();
		mockedGetThreadMessages.mockResolvedValueOnce(page(5, 'R1'));
		const reopen = loadThreadMessages(thread);
		await flushPromises();
		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(2);
		releaseOlder(5, 'R2');
		await Promise.all([older, reopen]);

		expect(mockedGetThreadMessages).toHaveBeenLastCalledWith({ tmid: thread.tmid, offset: 0, count: 50 });
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('drops a first page that lands after its thread view closed', async () => {
		const closeView = retainThreadPagination(thread.tmid);
		const releaseFirst = deferPage();
		const first = loadThreadMessages(thread);
		await flushPromises();

		closeView();
		releaseFirst(1, 'R1');
		await first;

		expect(dbBatch()).not.toHaveBeenCalled();
		await loadFirstPage(3, 'R1');
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});

	it('requests the first page again when the thread reopens while a reload is in flight', async () => {
		const closeView = retainThreadPagination(thread.tmid);
		await loadFirstPage(5, 'R1');
		const releaseReload = deferPage();
		const reload = loadThreadMessages(thread);
		await flushPromises();

		closeView();
		mockedGetThreadMessages.mockResolvedValueOnce(page(5, 'R1'));
		const reopen = loadThreadMessages(thread);
		releaseReload(5, 'R1');
		await Promise.all([reload, reopen]);

		expect(mockedGetThreadMessages).toHaveBeenCalledTimes(3);
		expect(areOlderThreadMessagesMissing(thread.tmid)).toBe(true);
	});
});
