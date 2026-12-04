---
name: verify-parse-store
description: Model check of the message parse store (parsedRoots LRU cache, listenersByKey, parsingKeys, off-thread parse, plain-text roots for empty and over-long messages) with tla-ts — every mounted message eventually shows its root, the cache never evicts a root a mounted message listens to, no key stays "parsing" with no parse running, and no key parses twice. Use when changing app/containers/markdown/parseMessage.ts, parseOffThread.ts, hooks/useMessageRoot.ts, or bumping react-native-worklets.
metadata:
  covers:
    - app/containers/markdown/parseMessage.ts
    - app/containers/markdown/parseOffThread.ts
    - app/containers/markdown/hooks/useMessageRoot.ts
    - app/containers/markdown/toPlainTextRoot.ts
    - app/containers/markdown/index.tsx
    - package.json
  check: SKIP_KNOWN=1 "$SKILL_DIR/run.sh"
---

# Verify the message parse store

## The property

`useMessageRoot` (`app/containers/markdown/hooks/useMessageRoot.ts`) returns the server `md` when there is one; otherwise it reads `getParsedRoot(msg, options)` with `useSyncExternalStore`, subscribing through `subscribeToParsedRoot` (`app/containers/markdown/parseMessage.ts`). The store keeps `parsedRoots` (an LRU of `PARSE_CACHE_MAX` = 200 that `cacheRoot` trims by evicting only keys with no listeners, oldest first), `listenersByKey` and `parsingKeys`. `getParsedRoot` caches `toPlainTextRoot(msg)` on read for an empty `msg` or one over `MESSAGE_MAX_PARSE_LENGTH`; for every other `msg`, `subscribeToParsedRoot` starts `parseOffThread` (`app/containers/markdown/parseOffThread.ts`) on a worklet runtime when the first listener for a key arrives and no root is cached or parsing. `parseOffThread` reports every failure, synchronous or async, as `onParsed(null)`, which stores `toPlainTextRoot(msg)`. `Markdown` renders nothing when there is no root.

A **mounted message** is a `useMessageRoot` without a server `md` and with a live subscription.

1. `mountedMessageStillGetsARoot` (invariant) and `mountedAndBlank` (leads-to): every mounted message eventually shows its root. The invariant says a mounted message that shows nothing has a parse in flight for its key, or a cached root it was notified of and will render next.
2. `mountedRootStaysCached` (invariant): a mounted message that shows its root still has that root cached, so its next render reads it again.
3. `parsingKeyHasParseInFlight` (invariant): a key in `parsingKeys` always has a parse in flight.
4. `noDuplicateParse` (invariant): a key starts a parse only when none is in flight and no root is cached.

**Harm if broken:** a message in the room goes or stays blank until the user leaves the room (1, 2, 3); the worker runtime parses the same text twice (4).

## How it checks

Tool: tla-ts 0.0.10 (TLA+ model checker that runs on Node; compiles the TypeScript model to TLA+). The question is whether events in some order break the store, so a model checker over a small model fits; the order of mounts, unmounts, renders and parse settles is what tests don't enumerate.

- `model/parse-store.ts`: the model. Each exported action is one event, atomic as in the code (all store code runs on the JS thread without awaits):
  - `mount(view, key, parseOffThreadFailsSynchronously)`: render reads `getParsedRoot`, React's passive effect runs `subscribeToParsedRoot`, then React reads the snapshot again. When subscribe calls `parseOffThread`, the parse is either scheduled, or fails synchronously (`createWorkletRuntime` or `runOnRuntimeAsync` throwing), which `parseOffThread` catches and turns into `onParsed(null)`: `storeParsedRoot` runs inside subscribe, after the listener and the parsing key were added.
  - `unmount(view)`: the returned unsubscribe. A `msg` or options change is an unmount plus a mount (new `subscribe` from `useCallback`).
  - `parseResolves(key)` / `parseRejects(key)`: `.then(onParsed, error => onParsed(null))` in `parseOffThread` runs `storeParsedRoot` with a root or `toPlainTextRoot(msg)`.
  - `reactRendersNotified(view)`: React re-renders a notified view and reads `getParsedRoot`.
  - `parentRerenders(view)`: any other re-render, which reads `getParsedRoot` again.
- `model/parse-store.view.ts`: chart labels for `/statechart`.
- `run.sh`: copies the model to `.scratch/verify-parse-store/run-<mode>/`, compiles it, and checks each property in its own TLC run so each gets its own pass/fail and shortest path.
- `replay/parseStore.replay.test.ts`: Jest replays, against the real code with `PARSE_CACHE_MAX` = 200, of the two findings this check found and that are now fixed (eviction of a listened key, synchronous parse failure).

### Abstractions

- Keys `a`, `b`, `c` stand for distinct `parseCacheKey(msg, options)` values of messages parsed off thread; key `d` stands for a message `getParsedRoot` shows as `toPlainTextRoot` without parsing (empty, or over `MESSAGE_MAX_PARSE_LENGTH`). Views `v1`, `v2` for mounted `useMessageRoot`s.
- `PARSE_CACHE_MAX = 2` stands for 200. `cacheRoot` only compares `size >= PARSE_CACHE_MAX` and walks `Map` insertion order deleting unlistened keys until `size < PARSE_CACHE_MAX`, so the evicted keys are the first `size - MAX + 1` unlistened ones; any eviction behaviour with 200 shows up with MAX + 1 keys. 2 is the smallest bound where `markRecentlyUsed` can reorder the cache. The Jest replay confirms the eviction behaviour at 200.
- `parsedRoots` is an array of keys in insertion order; `Map.set` on a present key keeps its position, which the model mirrors.
- A root is present or absent; its content is not modelled.
- `getParsedRoot` writing the plain-text root into the cache during render is `cacheOnRead`, run before subscribe and at every snapshot read.
- Parses in flight per key are capped at 2 (enough to see a duplicate).
- Fairness: a parse in flight eventually resolves, and a notified view is eventually re-rendered. Mounts, unmounts and parent re-renders are free.

### Not modelled

- A server `md`: no subscription (`ignoreStoreChanges`).
- React concurrent-render details: render, subscribe and the post-subscribe snapshot check are one step; a render whose commit never happens (no subscribe) is not modelled.
- `onParsed` itself throwing inside `.then` (the rejection handler does not catch it).
- Parse correctness (see `verify-message-markdown`).
- The cache size bound: when every cached key is listened to, `parsedRoots` grows past `PARSE_CACHE_MAX` (by design, bounded by the mounted messages); no property states a size limit.

## Run it

```bash
.claude/skills/verify-parse-store/run.sh                                        # every finding fails the run
SKIP_KNOWN=1 .claude/skills/verify-parse-store/run.sh                           # excuse all known findings (none today); use this to judge a change
MODEL=/path/to/variant.ts SKIP_KNOWN=1 .claude/skills/verify-parse-store/run.sh  # check an edited copy of the model
```

Needs `pnpm` (it runs `pnpm dlx tla-ts@0.0.10`; first run downloads it). About 6–7 seconds, 3,622 distinct states (25,721 generated). Exit 0: every property holds; 1: one breaks; 2: the model does not compile.

Each property prints `PASS name (states)` or `FAIL name`, the action trace (shortest for invariants; a lasso ending in `Back to state N` for `mountedAndBlank`), and `matches known findings: none (new)`.

Read every result with `/statechart` (run it on `.scratch/verify-parse-store/run-<mode>/parse-store.ts`; the view file is copied beside it). It turns each trace into states in plain words and draws the chart.

Replay the fixed findings against the real code:

```bash
pnpm test .claude/skills/verify-parse-store/replay
```

These tests assert the fixed behaviour; a failure means a fix regressed.

The model can still fail: with eviction put back to "oldest key whatever its listeners", `mountedMessageStillGetsARoot`, `mountedRootStaysCached` and `mountedAndBlank` fail; with a synchronous failure that stores nothing (the old throw), `mountedMessageStillGetsARoot`, `parsingKeyHasParseInFlight` and `mountedAndBlank` fail.

## Known findings

None open. Fixed in the change after c851e386e6:

- `known-eviction-of-listened-key`: `storeParsedRoot` evicted the oldest root even while a mounted message listened to it, and nothing parsed it again: blank until every view of it unmounted. Now `cacheRoot` evicts only keys with no listeners.
- `known-sync-throw-in-parseOffThread`: a synchronous throw from `createWorkletRuntime` / `runOnRuntimeAsync` escaped subscribe and left the key in `parsingKeys` with a leaked listener. Now `parseOffThread` catches it, logs, and calls `onParsed(null)`.

When the check finds a bug that won't be fixed in the same change, add a ghost set to the model that marks the keys it touches, add an `excusedByKnownFinding` helper behind its own `SKIP_*` flag that `showsRootOrGone` and `parsingKeyHasParseInFlight` consult, add its name to `KNOWN_FINDINGS` in `run.sh` with a writer for a `known-findings-mode.ts` the model imports and a label in the `FAIL` branch, add a replay test, and list it here. Delete all of that when its fix lands.

## Real bug or modeling error?

A failure is a modeling error only when the model disagrees with the code. Check, in order:

1. **Replay it.** Write the trace as a Jest test in `replay/` that drives the real `subscribeToParsedRoot`/`useMessageRoot` (mock `parseOffThread` with a deferred `jest.fn()` and keep `useParseOptions` returning one stable object; a fresh object each render resubscribes every render and hides bugs). If every step happens, it is a real bug.
2. **Atomicity.** Each model action must match one synchronous run of code. If the code gains an `await` or a deferred callback in the store, split the action.
3. **Order inside actions.** `mount` mirrors `subscribeToParsedRoot` line by line, `cacheRoot`/`storeParsedRoot` mirror their namesakes, `cacheOnRead` mirrors `getParsedRoot`; check each against the current code.

Never weaken a property or drop an action to make it pass. Report a real bug with the trace in the code's words.

## Coverage and sync

Last confirmed to describe the code at commit `31c53ded60` (branch `feat/enriched-markdown-from-msg`, `fix(markdown): open a table link only when the touch is on its text on iOS`). No covered file changed since `b72052fb25`. Covered:

- `app/containers/markdown/parseMessage.ts`: `MESSAGE_MAX_PARSE_LENGTH` (as the plain-text key), `PARSE_CACHE_MAX`, `parsedRoots`, `listenersByKey`, `parsingKeys`, `isParsedOffThread`, `evictUnlistenedRootsOverLimit`, `cacheRoot`, `markRecentlyUsed`, `storeParsedRoot`, `getParsedRoot`, `subscribeToParsedRoot` and its unsubscribe.
- `app/containers/markdown/parseOffThread.ts`: `parseOffThread` (settle, and a synchronous throw reported as `onParsed(null)`), `getParserRuntime`.
- `app/containers/markdown/hooks/useMessageRoot.ts`: the `useSyncExternalStore` subscription and snapshot.
- `app/containers/markdown/toPlainTextRoot.ts`: only that a failed parse, an empty message and an over-long message still get a root.
- `react-native-worklets` `createWorkletRuntime` / `runOnRuntimeAsync` (`node_modules/react-native-worklets/src/runtimes.native.ts`): which throws are synchronous.

To see whether the check needs another look:

```bash
git diff 31c53ded60 -- app/containers/markdown/parseMessage.ts app/containers/markdown/parseOffThread.ts app/containers/markdown/hooks/useMessageRoot.ts app/containers/markdown/toPlainTextRoot.ts app/containers/markdown/index.tsx package.json
```

When the diff is non-empty, update the model to match the code, rerun with and without `SKIP_KNOWN=1`, rerun the replays, and only then move the sync commit forward. `/maintain-formal-verification-skill` walks through this.
