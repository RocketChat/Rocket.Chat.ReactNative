import { type Model, Q } from '@nozbe/watermelondb';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import database from '../database';
import log from './helpers/log';
import { Encryption } from '../encryption';
import protectedFunction from './helpers/protectedFunction';
import buildMessage from './helpers/buildMessage';
import { keepDownloadedMedia } from './helpers/keepDownloadedMedia';
import { type IMessage } from '~/definitions/IMessage';
import { type TThreadMessageModel } from '~/definitions/IThreadMessage';
import { type TThreadModel } from '~/definitions/IThread';
import { getThreadById } from '../database/services/Thread';
import { getThreadMessageById } from '../database/services/ThreadMessage';
import { tsToMs } from '../dayjs';
import { getSingleMessage, getThreadMessages } from '../services/restApi';
import { store as reduxStore } from '../store/auxStore';
import { compareServerVersion } from './helpers/compareServerVersion';
import planMessageWrites from './helpers/planMessageWrites';

interface IThreadLocation {
	tmid: string;
	rid: string;
}

interface IThreadMessageTarget {
	id: string;
	ts: Date | string | number;
}

interface IPaginationState {
	loaded: number;
	total: number;
	fullyPaged: boolean;
	oldestTs: number;
	reachedOldest: boolean;
}

interface IThreadPager {
	state?: IPaginationState;
	firstPage?: Promise<boolean>;
	parentMissing?: boolean;
}

const THREAD_PAGE_SIZE = 50;

const pagination = new Map<string, IThreadPager>();
const viewCount = new Map<string, number>();
const inFlight = new Map<string, Promise<boolean>>();
const loadedListeners = new Set<() => void>();

export const subscribeThreadLoaded = (listener: () => void) => {
	loadedListeners.add(listener);
	return () => {
		loadedListeners.delete(listener);
	};
};

export const retainThreadPagination = (tmid: string): (() => void) => {
	viewCount.set(tmid, (viewCount.get(tmid) ?? 0) + 1);
	return () => {
		const remaining = (viewCount.get(tmid) ?? 1) - 1;
		if (remaining > 0) {
			viewCount.set(tmid, remaining);
			return;
		}
		viewCount.delete(tmid);
		pagination.delete(tmid);
	};
};

export const releaseUnretainedThreadPagination = (tmid: string) => {
	if (!viewCount.has(tmid)) {
		pagination.delete(tmid);
	}
};

const pagerFor = (tmid: string): IThreadPager => {
	const pager = pagination.get(tmid) ?? {};
	pagination.set(tmid, pager);
	return pager;
};

export const areOlderThreadMessagesMissing = (tmid: string): boolean => pagination.get(tmid)?.state?.reachedOldest === false;

async function prepareThreadUpsert(threadParent: TThreadModel | undefined, rid: string): Promise<Model | null> {
	if (!threadParent) {
		return null;
	}
	const threadsCollection = database.active.get('threads');
	const threadRecord = await getThreadById(threadParent._id);
	if (!threadRecord) {
		return threadsCollection.prepareCreate(
			protectedFunction((t: TThreadModel) => {
				t._raw = sanitizedRaw({ id: threadParent._id }, threadsCollection.schema);
				Object.assign(t, threadParent);
				if (t.subscription) {
					t.subscription.id = rid;
				}
			})
		);
	}
	if (tsToMs(threadRecord._updatedAt) < tsToMs(threadParent._updatedAt)) {
		return threadRecord.prepareUpdate(
			protectedFunction((t: TThreadModel) => {
				const { attachments } = t;
				Object.assign(t, threadParent);
				t.attachments = keepDownloadedMedia(threadParent.attachments, attachments);
			})
		);
	}
	return null;
}

const buildAndDecrypt = async (messages: IMessage[]): Promise<TThreadMessageModel[]> => {
	const built = messages.map(m => buildMessage(m)).filter((m): m is TThreadMessageModel => !!m);
	return built.length ? ((await Encryption.decryptMessages(built)) as TThreadMessageModel[]) : [];
};

async function saveThreadMessages({
	rid,
	threadParent,
	messages
}: IThreadLocation & { threadParent: IMessage | null; messages: IMessage[] }): Promise<void> {
	if (!messages.length && !threadParent) {
		return;
	}
	const [[parent], data] = await Promise.all([buildAndDecrypt(threadParent ? [threadParent] : []), buildAndDecrypt(messages)]);
	const db = database.active;
	const threadMessagesCollection = db.get('thread_messages');
	const allThreadMessagesRecords = await threadMessagesCollection.query(Q.where('id', Q.oneOf(data.map(m => m._id)))).fetch();
	const writes = planMessageWrites(
		data,
		allThreadMessagesRecords,
		(record, message) => tsToMs(record._updatedAt) < tsToMs(message._updatedAt)
	);

	const threadMessagesToCreate = writes.create.map(threadMessage =>
		threadMessagesCollection.prepareCreate(
			protectedFunction((tm: TThreadMessageModel) => {
				tm._raw = sanitizedRaw({ id: threadMessage._id }, threadMessagesCollection.schema);
				Object.assign(tm, threadMessage);
				if (tm.subscription) {
					tm.subscription.id = rid;
				}
				if (threadMessage.tmid) {
					tm.rid = threadMessage.tmid;
				}
				delete threadMessage.tmid;
			})
		)
	);

	const threadMessagesToUpdate = writes.update.map(({ record: threadMessage, message: newThreadMessage }) => {
		return threadMessage.prepareUpdate(
			protectedFunction((tm: TThreadMessageModel) => {
				const { attachments } = tm;
				Object.assign(tm, newThreadMessage);
				tm.attachments = keepDownloadedMedia(newThreadMessage.attachments, attachments);
				if (threadMessage.tmid) {
					tm.rid = threadMessage.tmid;
				}
				delete threadMessage.tmid;
			})
		);
	});

	const threadToUpsert = await prepareThreadUpsert(parent, rid);
	const records = [threadToUpsert, ...threadMessagesToCreate, ...threadMessagesToUpdate].filter(Boolean) as Model[];
	if (!records.length) {
		return;
	}

	await db.write(async () => {
		await db.batch(records);
	});
}

const requestPage = async (tmid: string, offset: number, previous?: IPaginationState) => {
	const page = await getThreadMessages({ tmid, offset, count: THREAD_PAGE_SIZE });
	const deleted = previous && offset > 0 ? previous.total - page.total : 0;
	if (deleted <= 0) {
		return { ...page, offset };
	}
	const rewound = Math.max(0, offset - deleted);
	return { ...(await getThreadMessages({ tmid, offset: rewound, count: THREAD_PAGE_SIZE })), offset: rewound };
};

const fetchThreadParent = async (tmid: string, pager: IThreadPager): Promise<IMessage | null> => {
	try {
		const result = await getSingleMessage(tmid);
		pager.parentMissing = false;
		return result.success ? result.message : null;
	} catch (e) {
		log(e);
		pager.parentMissing = true;
		return null;
	}
};

const fetchPage = async (thread: IThreadLocation, pager: IThreadPager, requestedOffset: number): Promise<boolean> => {
	const previous = pager.state;
	const wantsParent = requestedOffset === 0 || pager.parentMissing;
	const parentRequest =
		wantsParent && compareServerVersion(reduxStore.getState().server.version, 'greaterThanOrEqualTo', '8.8.0')
			? fetchThreadParent(thread.tmid, pager)
			: null;
	try {
		const { messages, total, threadParent: pageParent, offset } = await requestPage(thread.tmid, requestedOffset, previous);
		const threadParent = wantsParent ? (pageParent ?? (await (parentRequest ?? fetchThreadParent(thread.tmid, pager)))) : null;
		if (pageParent) {
			pager.parentMissing = false;
		}
		if (pagination.get(thread.tmid) !== pager) {
			return false;
		}
		const resumed = offset === 0 && previous?.total === total ? previous : undefined;
		const loaded = Math.max(offset + messages.length, resumed?.loaded ?? 0);
		const fullyPaged = !messages.length || loaded >= total;
		const oldest = messages.at(-1);
		pager.state = {
			loaded,
			total,
			fullyPaged,
			oldestTs: Math.min(oldest ? tsToMs(oldest.ts) : Infinity, resumed?.oldestTs ?? Infinity),
			reachedOldest: !!previous?.reachedOldest || fullyPaged
		};
		await saveThreadMessages({ ...thread, threadParent, messages });
		return messages.length > 0;
	} catch (e) {
		log(e);
		pager.state = previous;
		if (wantsParent) {
			await parentRequest;
			pager.parentMissing = true;
		}
		return false;
	}
};

const track = (tmid: string, run: () => Promise<boolean>): Promise<boolean> => {
	const pending = inFlight.get(tmid);
	const request: Promise<boolean> = (async () => {
		await pending;
		const result = await run();
		loadedListeners.forEach(listener => listener());
		return result;
	})().finally(() => {
		if (inFlight.get(tmid) === request) {
			inFlight.delete(tmid);
		}
	});
	inFlight.set(tmid, request);
	return request;
};

const loadFirstPage = (thread: IThreadLocation): Promise<boolean> => {
	const pager = pagerFor(thread.tmid);
	if (!pager.firstPage) {
		pager.firstPage = track(thread.tmid, () => fetchPage(thread, pager, 0)).finally(() => {
			pager.firstPage = undefined;
		});
	}
	return pager.firstPage;
};

const loadNextPage = (thread: IThreadLocation): Promise<boolean> => {
	const pager = pagerFor(thread.tmid);
	if (!pager.state) {
		return loadFirstPage(thread);
	}
	return track(thread.tmid, () => {
		const { state } = pager;
		if (!state) {
			return Promise.resolve(false);
		}
		if (!state.fullyPaged) {
			return fetchPage(thread, pager, state.loaded);
		}
		return pager.parentMissing ? fetchPage(thread, pager, 0) : Promise.resolve(false);
	});
};

export async function loadThreadMessages(thread: IThreadLocation): Promise<void> {
	await loadFirstPage(thread);
}

export async function loadOlderThreadMessages(thread: IThreadLocation): Promise<void> {
	await loadNextPage(thread);
}

const hasPagedTo = async (tmid: string, target: IThreadMessageTarget): Promise<boolean> => {
	const state = pagination.get(tmid)?.state;
	if (target.id === tmid) {
		return state?.reachedOldest === true;
	}
	if (!state) {
		return false;
	}
	const targetTs = tsToMs(target.ts);
	if (state.reachedOldest || targetTs > state.oldestTs) {
		return true;
	}
	return targetTs === state.oldestTs && !!(await getThreadMessageById(target.id));
};

export const loadThreadMessagesUntil = async (
	thread: IThreadLocation,
	target: IThreadMessageTarget,
	isWanted: () => boolean
): Promise<boolean> => {
	await inFlight.get(thread.tmid);
	let reached = await hasPagedTo(thread.tmid, target);
	let fetched = true;
	while (!reached && fetched && isWanted()) {
		fetched = await loadNextPage(thread);
		reached = await hasPagedTo(thread.tmid, target);
	}
	return reached && (target.id === thread.tmid || !!(await getThreadMessageById(target.id)));
};
