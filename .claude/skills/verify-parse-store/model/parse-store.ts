/*
 * Model of the message parse store, checked with tla-ts.
 *
 * Code it describes (sync commit in SKILL.md):
 *   app/containers/markdown/parseMessage.ts      parsedRoots, listenersByKey, parsingKeys, cacheRoot, storeParsedRoot,
 *                                                getParsedRoot, subscribeToParsedRoot
 *   app/containers/markdown/parseOffThread.ts    the parse: async settle, or a synchronous failure reported as onParsed(null)
 *   app/containers/markdown/hooks/useMessageRoot.ts   useSyncExternalStore(subscribe, () => getParsedRoot(msg, options))
 *
 * Abstractions:
 *   Key   = parseCacheKey(msg, options). a, b, c are messages parsed off thread; d is a message
 *           getParsedRoot shows as toPlainTextRoot without parsing (empty, or over MESSAGE_MAX_PARSE_LENGTH).
 *   View  = one useMessageRoot without a server md; two views.
 *   PARSE_CACHE_MAX = 2 stands for 200: cacheRoot only compares size >= MAX and evicts unlistened keys
 *   from the head of insertion order, so any trace with 200 maps to one with MAX + 1 keys. 2 is the
 *   smallest bound where markRecentlyUsed can reorder the cache.
 *   A root is "present or not"; its content is not modelled (resolve and reject both store one).
 */

type View = 'v1' | 'v2';
type Key = 'a' | 'b' | 'c' | 'd';
type ViewStatus = 'unmounted' | 'mounted';

const PARSE_CACHE_MAX = 2;
const VIEWS = new Set<View>(['v1', 'v2']);
const KEYS = new Set<Key>(['a', 'b', 'c', 'd']);
const PLAIN_TEXT_KEY: Key = 'd';

// parseMessage.ts parsedRoots, as keys in Map insertion order (index 0 is the oldest)
let parsedRoots: Key[] = [];
// parseMessage.ts listenersByKey, one listener per mounted view
let listenersByKey: Record<Key, Set<View>> = {
	a: new Set<View>(),
	b: new Set<View>(),
	c: new Set<View>(),
	d: new Set<View>()
};
// parseMessage.ts parsingKeys
let parsingKeys = new Set<Key>();
// parses scheduled on the worklet runtime that have not called onParsed yet (parseOffThread.ts)
let parsesInFlight: Record<Key, number> = { a: 0, b: 0, c: 0, d: 0 };

// useMessageRoot.ts: the view's subscription key and the last snapshot React rendered
let viewStatus: Record<View, ViewStatus> = { v1: 'unmounted', v2: 'unmounted' };
let viewKey: Record<View, Key> = { v1: 'a', v2: 'a' };
let readsRoot: Record<View, boolean> = { v1: false, v2: false };
// the listener fired (storeParsedRoot) and React has not re-rendered the view yet
let notified: Record<View, boolean> = { v1: false, v2: false };

let duplicateParse = false;

const hasListeners = (key: Key) => listenersByKey[key].size > 0;

const listensTo = (view: View, key: Key) => viewStatus[view] === 'mounted' && viewKey[view] === key;

// parseMessage.ts evictUnlistenedRootsOverLimit + cacheRoot: walk the keys oldest first, deleting
// each unlistened one until size < MAX, so the evicted keys are the first size - MAX + 1 unlistened ones.
const cacheRoot = (key: Key) => {
	const evictCount = parsedRoots.length - PARSE_CACHE_MAX + 1;
	const evicted = evictCount > 0 ? parsedRoots.filter(cached => !hasListeners(cached)).slice(0, evictCount) : [];
	parsedRoots = parsedRoots.filter(cached => !evicted.includes(cached));
	if (!parsedRoots.includes(key)) {
		parsedRoots = [...parsedRoots, key];
	}
};

// parseMessage.ts storeParsedRoot
const storeParsedRoot = (key: Key) => {
	cacheRoot(key);
	parsingKeys.delete(key);
	notified = {
		v1: notified.v1 || listensTo('v1', key),
		v2: notified.v2 || listensTo('v2', key)
	};
};

// parseMessage.ts getParsedRoot: a cached root, else for the plain-text key toPlainTextRoot cached now.
const cacheOnRead = (key: Key) => {
	if (key === PLAIN_TEXT_KEY && !parsedRoots.includes(key)) {
		cacheRoot(key);
	}
};

/**
 * React mounts a message view: render reads getSnapshot, the passive effect calls
 * subscribeToParsedRoot, and React reads getSnapshot again. When subscribe calls parseOffThread,
 * the parse is either scheduled, or fails synchronously (createWorkletRuntime or runOnRuntimeAsync
 * throwing), which parseOffThread catches and reports as onParsed(null): storeParsedRoot runs
 * inside subscribe, after the listener and the parsing key were added.
 */
export const mount = (view: View, key: Key, parseOffThreadFailsSynchronously: boolean) => {
	if (viewStatus[view] !== 'unmounted') return;
	const callsParseOffThread = key !== PLAIN_TEXT_KEY && !hasListeners(key) && !parsedRoots.includes(key) && !parsingKeys.has(key);
	if (parseOffThreadFailsSynchronously && !callsParseOffThread) return;
	cacheOnRead(key);
	const hadListeners = hasListeners(key);
	listenersByKey[key].add(view);
	if (!hadListeners) {
		if (parsedRoots.includes(key)) {
			parsedRoots = [...parsedRoots.filter(cached => cached !== key), key];
		} else if (key !== PLAIN_TEXT_KEY && !parsingKeys.has(key)) {
			parsingKeys.add(key);
			if (parsesInFlight[key] > 0 || parsedRoots.includes(key)) {
				duplicateParse = true;
			}
			if (parseOffThreadFailsSynchronously) {
				storeParsedRoot(key);
			} else {
				parsesInFlight[key] = Math.min(parsesInFlight[key] + 1, 2);
			}
		}
	}
	viewStatus[view] = 'mounted';
	viewKey[view] = key;
	cacheOnRead(key);
	readsRoot[view] = parsedRoots.includes(key);
	notified[view] = false;
};

/** React unmounts the view (or its msg/options change): the unsubscribe from subscribeToParsedRoot runs. */
export const unmount = (view: View) => {
	if (viewStatus[view] !== 'mounted') return;
	const key = viewKey[view];
	listenersByKey[key].delete(view);
	viewStatus[view] = 'unmounted';
	viewKey[view] = 'a';
	readsRoot[view] = false;
	notified[view] = false;
};

/** @fair The worklet parse resolves: .then(onParsed) stores the root (parseOffThread.ts). */
export const parseResolves = (key: Key) => {
	if (parsesInFlight[key] === 0) return;
	parsesInFlight[key] = parsesInFlight[key] - 1;
	storeParsedRoot(key);
};

/** The worklet parse rejects: onParsed(null) stores toPlainTextRoot(msg) (parseOffThread.ts, parseMessage.ts). */
export const parseRejects = (key: Key) => {
	if (parsesInFlight[key] === 0) return;
	parsesInFlight[key] = parsesInFlight[key] - 1;
	storeParsedRoot(key);
};

/** @fair React re-renders a notified view and reads getSnapshot (useMessageRoot.ts). */
export const reactRendersNotified = (view: View) => {
	if (viewStatus[view] !== 'mounted' || !notified[view]) return;
	cacheOnRead(viewKey[view]);
	readsRoot[view] = parsedRoots.includes(viewKey[view]);
	notified[view] = false;
};

/** A parent re-renders the view, which reads getSnapshot again (useMessageRoot.ts). */
export const parentRerenders = (view: View) => {
	if (viewStatus[view] !== 'mounted') return;
	cacheOnRead(viewKey[view]);
	readsRoot[view] = parsedRoots.includes(viewKey[view]);
};

const showsRootOrGone = (view: View) => viewStatus[view] !== 'mounted' || readsRoot[view];

/** A mounted message that shows nothing has a parse in flight, or a root waiting for its next render. */
export const mountedMessageStillGetsARoot = () =>
	[...VIEWS].every(
		view => showsRootOrGone(view) || parsesInFlight[viewKey[view]] > 0 || (notified[view] && parsedRoots.includes(viewKey[view]))
	);

/** A message key marked as parsing always has a parse in flight. */
export const parsingKeyHasParseInFlight = () => [...KEYS].every(key => !parsingKeys.has(key) || parsesInFlight[key] > 0);

/** A message key starts a parse only when none is in flight and no root is cached. */
export const noDuplicateParse = () => !duplicateParse;

/** A mounted message keeps its root cached: the cache never evicts a key a view listens to. */
export const mountedRootStaysCached = () =>
	[...VIEWS].every(view => !showsRootOrGone(view) || viewStatus[view] !== 'mounted' || parsedRoots.includes(viewKey[view]));

/** @leadsTo showsRootOrGone Every mounted message eventually shows its root. */
export const mountedAndBlank = (view: View) => !showsRootOrGone(view);
