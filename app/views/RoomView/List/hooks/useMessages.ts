import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Q } from '@nozbe/watermelondb';
import { type Subscription } from 'rxjs';
import { useDispatch, useStore } from 'react-redux';

import { type IApplicationState } from '~/definitions/redux';
import { type RoomType } from '~/definitions/IRoom';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { fetchQuerySync } from '~/lib/database/readSync';
import database from '~/lib/database';
import { getMessageById } from '~/lib/database/services/Message';
import { getThreadById } from '~/lib/database/services/Thread';
import { tsToMs } from '~/lib/dayjs';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import {
	subscribeThreadLoaded,
	areOlderThreadMessagesMissing,
	loadOlderThreadMessages,
	retainThreadPagination
} from '~/lib/methods/loadThreadMessages';
import { readThreads } from '~/lib/services/restApi';
import { MAX_AUTO_LOADS, QUERY_SIZE } from '../constants';
import { buildVisibleSystemTypesClause, isHiddenSystemMessage, isLoaderMessage } from '../visibleSystemMessages';
import { roomHistoryRequest } from '~/actions/room';
import { isNewerLoader, raiseOrRelease } from '~/views/RoomView/services/anchorResolver';
import { findNewerLoaderAbove } from '~/views/RoomView/services/getLocalAnchor';

const findFirstLoaderId = (messages: TAnyMessageModel[]): string | null => messages.find(isLoaderMessage)?.id ?? null;

interface IObservedWindow {
	rows: TAnyMessageModel[];
	threadParent: TAnyMessageModel | null;
	windowKey: number;
	initialMessageId?: string;
}

const INITIAL_WINDOW: IObservedWindow = { rows: [], threadParent: null, windowKey: 0 };

interface IWindowQuery {
	rid: string;
	tmid?: string;
	hideSystemMessages: string[];
	showMessageInMainThread: boolean;
	highTs?: number | null;
	windowSize?: number;
}
const getWindowClauses = ({
	rid,
	tmid,
	hideSystemMessages,
	showMessageInMainThread,
	highTs,
	windowSize = QUERY_SIZE
}: IWindowQuery): Q.Clause[] => {
	const visibleSystemClause = buildVisibleSystemTypesClause(hideSystemMessages);
	return [
		Q.where('rid', tmid ?? rid),
		...(visibleSystemClause ? [visibleSystemClause] : []),
		...(highTs != null ? [Q.where('ts', Q.lte(highTs))] : []),
		...(!tmid && !showMessageInMainThread ? [Q.or(Q.where('tmid', null), Q.where('tshow', Q.eq(true)))] : []),
		Q.sortBy('ts', Q.desc),
		Q.take(tmid ? windowSize + 1 : windowSize)
	];
};

export const useMessages = ({
	rid,
	tmid,
	showMessageInMainThread,
	serverVersion,
	hideSystemMessages,
	t
}: {
	rid: string;
	tmid?: string;
	showMessageInMainThread: boolean;
	serverVersion: string | null;
	hideSystemMessages: string[];
	t: RoomType;
}) => {
	const [observedWindow, setObservedWindow] = useState<IObservedWindow>(() => {
		if (tmid || !rid) return INITIAL_WINDOW;
		const clauses = getWindowClauses({ rid, hideSystemMessages, showMessageInMainThread });
		const rows = fetchQuerySync(database.active.get('messages').query(...clauses));
		return rows.length ? { ...INITIAL_WINDOW, rows } : INITIAL_WINDOW;
	});
	const olderThreadMessagesMissing = useSyncExternalStore(
		subscribeThreadLoaded,
		() => !!tmid && areOlderThreadMessagesMissing(tmid)
	);
	const messages = useMemo(() => {
		const { rows, threadParent } = observedWindow;
		return threadParent && !olderThreadMessagesMissing ? [...rows, threadParent] : rows;
	}, [observedWindow, olderThreadMessagesMissing]);
	const count = useRef(QUERY_SIZE);
	// Optional UPPER ts bound for the Message Window. null => Live Window (newest-first, follows the
	// Live Tail). A finite number (ms since epoch) => Anchored Window pinned below the Live Tail.
	const [bound, setBound] = useState<{ highTs: number | null; windowKey: number; initialMessageId?: string }>({
		highTs: null,
		windowKey: 0
	});
	const { highTs, windowKey, initialMessageId } = bound;
	const latestHighTs = useRef<number | null>(null);
	const growWindowToBound = useCallback((next: number | null) => {
		latestHighTs.current = next;
		count.current += QUERY_SIZE;
		setBound(current => ({ ...current, highTs: next }));
	}, []);
	const thread = useRef<TAnyMessageModel | null>(null);
	const subscription = useRef<Subscription | null>(null);
	const lastDispatchedLoaderId = useRef<string | null>(null);
	const autoLoadCount = useRef(0);
	// Tracks whether the boundary Newer Loader of the current Anchored Window (t === NEXT_CHUNK,
	// ts === highTs) was present in the PREVIOUS emit. When it flips present → absent, loadNextMessages
	// has consumed it → that is the rejoin signal. Reset whenever the anchor (highTs) changes.
	const boundaryLoaderPresent = useRef(false);
	const dispatch = useDispatch();
	const store = useStore<IApplicationState>();

	const unsubscribe = useCallback(() => {
		subscription.current?.unsubscribe();
	}, []);

	const readThread = useDebounce(async () => {
		if (tmid) {
			try {
				await readThreads(tmid);
			} catch {
				// Do nothing
			}
		}
	}, 1000);

	useEffect(() => readThread.cancel, [readThread]);

	// Rejoin the Live Tail from an Anchored Window. Called on each emit while anchored: when the
	// boundary Newer Loader (ts === highTs) flips present → absent, loadNextMessages has consumed it
	// and written the next batch + a new loader ABOVE the current bound — which the bounded
	// observation (ts <= highTs) cannot see. So read that region directly and let the pure resolver
	// decide whether to RAISE the bound (climb toward live) or RELEASE to a Live Window (Gap closed).
	const raiseOrReleaseAnchor = useCallback(
		async (observed: TAnyMessageModel[], currentHighTs: number) => {
			const wasPresent = boundaryLoaderPresent.current;
			const isPresent = observed.some(m => isNewerLoader(m) && tsToMs(m.ts) === currentHighTs);
			boundaryLoaderPresent.current = isPresent;

			// Only a present → absent transition is a consume. Anything else (still present, or never
			// present) leaves the anchor untouched.
			if (!wasPresent || isPresent) {
				return;
			}

			// Pin to the subscription that fired this emit. fetchMessages reassigns subscription.current on
			// every re-subscribe (room switch, another raise); if that happens during the awaits below, this
			// invocation is stale and must not mutate count / highTs for the new window.
			const sub = subscription.current;

			const loader = await findNewerLoaderAbove(rid, currentHighTs, 'closestToLiveTail');

			if (subscription.current !== sub) {
				return;
			}

			const next = raiseOrRelease(loader ? [loader] : [], currentHighTs);

			if (next === null) {
				// Gap closed → release to a Live Window. First grow count by the number of messages now
				// above the old bound (contiguous to the Live Tail, all cached): otherwise the released
				// take(count) re-anchors at the tail and evicts the deep target the user is reading,
				// snapping the list to live. Over-counting rows the visible window filters out (system /
				// thread rows) only adds harmless margin; a failed count still releases, just without growth.
				let aboveCount = 0;
				try {
					aboveCount = await database.active
						.get('messages')
						.query(Q.where('rid', rid), Q.where('ts', Q.gt(currentHighTs)))
						.fetchCount();
				} catch {
					// Best-effort: fall back to releasing without growth rather than getting stuck anchored.
				}
				if (subscription.current !== sub) {
					return;
				}
				count.current += aboveCount;
				growWindowToBound(null);
				return;
			}
			growWindowToBound(next);
		},
		[rid, growWindowToBound]
	);

	const observeWindow = useCallback(async () => {
		unsubscribe();
		if (!rid) {
			return;
		}

		const db = database.active;

		if (tmid) {
			// Prefer threads table; fall back to messages while thread record isn't available yet
			if (!thread.current || thread.current.collection.table !== 'threads') {
				thread.current = await getThreadById(tmid);
				if (!thread.current) {
					thread.current = await getMessageById(tmid);
				}
			}
		}

		const windowSize = count.current;
		const clauses = getWindowClauses({ rid, tmid, hideSystemMessages, showMessageInMainThread, highTs, windowSize });

		const observable = db
			.get(tmid ? 'thread_messages' : 'messages')
			.query(...clauses)
			.observe();

		subscription.current = observable.subscribe(result => {
			const hasOlderRows = result.length > windowSize;
			const threadParent =
				tmid && thread.current && !hasOlderRows && !isHiddenSystemMessage(thread.current, hideSystemMessages)
					? thread.current
					: null;

			// Thread / local windows are never anchored, so rejoin only applies to the bounded main room.
			if (!tmid && highTs != null) {
				raiseOrReleaseAnchor(result as TAnyMessageModel[], highTs).catch(() => {});
			}

			if (tmid) {
				readThread();
			}
			setObservedWindow(previous => {
				if (
					previous !== INITIAL_WINDOW &&
					previous.windowKey === windowKey &&
					previous.initialMessageId === initialMessageId &&
					!previous.threadParent &&
					!tmid &&
					previous.rows.length === result.length &&
					result.every((row, index) => previous.rows[index] === row)
				)
					return previous;
				return { rows: hasOlderRows ? result.slice(0, windowSize) : result, threadParent, windowKey, initialMessageId };
			});
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps -- readThread is omitted intentionally: useDebouncedCallback stores func in a ref so changes propagate without recreating observeWindow; hideSystemMessages must stay so the DB re-queries for proper pagination
	}, [
		rid,
		tmid,
		showMessageInMainThread,
		hideSystemMessages,
		highTs,
		windowKey,
		initialMessageId,
		unsubscribe,
		raiseOrReleaseAnchor
	]);

	const fetchMessages = useCallback(() => {
		count.current += QUERY_SIZE;
		return observeWindow();
	}, [observeWindow]);

	const reseedWindowAt = useCallback((next: number | null, messageId?: string) => {
		if (latestHighTs.current === next) {
			return false;
		}
		latestHighTs.current = next;
		count.current = QUERY_SIZE;
		// Fresh anchor (jump / jump-to-bottom): clear the boundary-loader tracking so the first emit of
		// the new bound cannot be mistaken for a consume (its wasPresent baseline starts false).
		boundaryLoaderPresent.current = false;
		setBound(current => ({ highTs: next, windowKey: current.windowKey + 1, initialMessageId: messageId }));
		return true;
	}, []);

	useLayoutEffect(() => {
		observeWindow();
		return unsubscribe;
	}, [observeWindow, unsubscribe]);

	useEffect(() => {
		if (!tmid) {
			return;
		}
		return retainThreadPagination(tmid);
	}, [tmid]);

	const loadOlderMessages = useCallback(() => {
		fetchMessages();
		if (tmid) {
			loadOlderThreadMessages({ tmid, rid });
		}
	}, [fetchMessages, tmid, rid]);

	useEffect(
		() => {
			lastDispatchedLoaderId.current = findFirstLoaderId(messages);
			autoLoadCount.current = 0;
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps -- messages intentionally omitted: stale read at rid-change is the desired behaviour
		[rid]
	);

	/**
	 * Since 3.16.0, the server omits system messages when hideSystemMessages is set.
	 * Auto-dispatch until visible content appears or the safety cap is reached.
	 */
	useEffect(() => {
		// Anchored Window deliberately does not auto-follow; only a Live Window auto-dispatches.
		if (highTs != null) {
			return;
		}

		if (!compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '3.16.0') || !hideSystemMessages.length) {
			return;
		}

		if (autoLoadCount.current >= MAX_AUTO_LOADS) {
			return;
		}

		const loaderId = findFirstLoaderId(messages);

		if (loaderId && loaderId !== lastDispatchedLoaderId.current) {
			// Skip if a fetch for this loader is already in flight (push happens before the DB subscription emits)
			if (store.getState().room.historyLoaders.includes(loaderId)) {
				return;
			}
			lastDispatchedLoaderId.current = loaderId;
			autoLoadCount.current += 1;
			dispatch(roomHistoryRequest({ rid, t, loaderId }));
		}
	}, [highTs, serverVersion, rid, t, hideSystemMessages, messages, dispatch, store]);

	return [
		messages,
		fetchMessages,
		{
			highTs,
			reseedWindowAt,
			loadOlderMessages,
			windowKey: observedWindow.windowKey,
			initialMessageId: observedWindow.initialMessageId,
			hasObservedWindow: observedWindow !== INITIAL_WINDOW
		}
	] as const;
};
