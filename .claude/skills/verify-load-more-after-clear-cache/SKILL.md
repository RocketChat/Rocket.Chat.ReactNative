---
name: verify-load-more-after-clear-cache
description: Model-checks how a load-more history request (watchHistoryRequests in app/sagas/room.ts, getMoreMessages, loadMessagesForRoom and loadNextMessages with a loaderItem) writes its page through updateMessages, over every order of the server answer, Clear cache resetting the database (clearCache), a room sync after the reset that may store a load-more row with the same id again, a stream message or missed-messages sync that destroys the row, and a second request for the same row; then checks that recorded runs of the real updateMessages follow the model. Use before merging a change to updateMessages, the history loaders, clearCache or the history saga, or when messages loaded through "Load older"/"Load newer" show up after Clear cache without their load-more row, "Load newer" joins old messages and the Room jumps to the newest message, or a load-more row is destroyed twice or never.
metadata:
  covers:
    - app/lib/methods/updateMessages.ts
    - app/lib/methods/loadMessagesForRoom.ts
    - app/lib/methods/loadNextMessages.ts
    - app/lib/methods/getMoreMessages.ts
    - app/lib/methods/clearCache.ts
    - app/sagas/room.ts
  check: $SKILL_DIR/check.sh
---

# Verify load more after Clear cache

Two checks, run by one script:

- **Model check.** `model/LoadMoreAfterClearCache.tla` is a TLA+ model, checked by everystate (a TLA+ model checker that needs no Java) over every order of its events. It holds one Room with one load-more row (a `messages` record whose `t` is in `MESSAGE_TYPE_ANY_LOAD`, id `generateLoadMoreId(...)`), stored at the start, and two history requests (`r1`, `r2`) that each start from that row, as `watchHistoryRequests` starts one after `getMessageById(loaderId)` finds it.
- **Conformance.** `harness/loadMoreAfterClearCache.verify.ts` is a Jest test. It drives the real `updateMessages` through five runs, over a fake WatermelonDB with a serial write queue. It records one JSON line per model step, and `everystate conform` checks that each recorded run is a behavior of the model. When the code and the model disagree, a run stops conforming.

Every WatermelonDB write is one step. `updateMessages` runs inside `db.write`, and WatermelonDB runs writes one at a time in the order they were queued. The query requests the changed Message IDs, the Loader Row IDs derived from incoming Messages and the explicit `loaderItem` ID by primary key, and `fetchRoomRecords` then drops rows of another Room. The conformance harness applies the query with WatermelonDB's query matcher. The read, `isLoaderGone` check and `db.batch` cannot interleave with Clear cache or another write. The model keeps that queue as `queue`. Clear cache queues `db.write(() => db.unsafeResetDatabase())`. When the reset runs, WatermelonDB's `_abortPendingWork` rejects every write queued behind it (stage `aborted`). A write queued after the reset runs normally on the empty database.

## Rules

| Rule                      | Plain sentence                                                                                                                                                                 | Harm when broken                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LoaderGoneNeverWrites`   | A request handed a `loaderItem` never writes messages once no load-more row with that id is stored, whether Clear cache reset the database or another write destroyed the row. | After Clear cache, a page of old messages lands in the empty Room with no load-more row around it; a later "Load newer" joins them and the Room jumps to the newest message. |
| `StoredLoaderWrittenOnce` | A request whose load-more row is still stored at its write writes its page and destroys the row in that same write, and no stored row is destroyed by more than one write.     | The row never goes away (the history spinner or row stays), the page is dropped, or two writes both act on one gap and duplicate its page.                                   |

The row is identified by id, as `isLoaderGone` compares `record.id === loaderItem.id`. After Clear cache, the room sync (`loadMessagesForRoom` without a `loaderItem`) can store a row with the same id again, because `generateLoadMoreId` derives it from the same last message. A request that then writes, holding the old `loaderItem`, fills the same gap and destroys the new row. This is correct: both rules treat it as the same row. `loaderRemovals` restarts at 0 when the reset wipes the row and when the sync stores it again.

The checker also checks for deadlock: every state where nothing can happen has no queued write and no request in flight (`AllWritesSettled`, with the `Done` step).

## When to run it

Run it when a diff touches a file in `metadata.covers`, adds another caller of `updateMessages` with a `loaderItem`, another `unsafeResetDatabase`, or changes how `MESSAGE_TYPE_ANY_LOAD` or `generateLoadMoreId` build the load-more row. Look functions up by name, because line numbers move.

## Run

From the repo root:

```sh
.claude/skills/verify-load-more-after-clear-cache/check.sh
```

or `verify-gate run verify-load-more-after-clear-cache`, which runs the same script and records the pass. It runs `everystate@0.4.6` through `pnpm dlx`, and the conformance test through `pnpm jest`. It needs `node_modules` installed and GNU `timeout` (or `gtimeout`). It stops at 60 seconds and exits non-zero, because an unfinished check certifies nothing. At the sync commit it took 13.7 seconds wall clock on a cold Jest cache and 4 seconds on a warm one, and the model has 3,988 distinct states. It runs the model, the six mutants and the conformance test in parallel, each model check with `-workers auto`. It exits 0 only when every line is `PASS`, `CAUGHT` or `CONFORMS`. Its lines:

- `DRIFT`: a code line the model mirrors (the `ANCHORS` in `check.sh`) is gone or moved. The script also checks three more things: the `isLoaderGone` check sits right after the `allMessagesRecords` query inside `db.write`; `loadMessagesForRoom.ts` and `loadNextMessages.ts` each call `updateMessages` exactly twice; and, when `node_modules` is installed, WatermelonDB's `unsafeResetDatabase` still calls `_abortPendingWork`. A `DRIFT` means: read the change, mirror it in the model if it changes behavior, then update the anchor.
- `PASS current code`: the model, with both rules, has no violation. This line is about the model only. A change to the real code shows up as `DRIFT` or as a run that does not conform.
- `CAUGHT mutant …`: each mutant is the model with one change that the rules must catch, checked with only its target rule. `MISSED` means a rule stopped guarding what it claims. `STALE` means a mutated text is gone from the model, so update the mutant text in `check.sh`. `DEADLOCK` means the mutant stopped before its rule could break.
- `CONFORMS <run>`: the recorded run of the real `updateMessages` is a behavior of the model. `FAIL conformance <run>` names the `.out` file. It gives the first observation that no model step can explain.

Mutants:

- `no-loader-guard` (both rules): the code before the fix, without the `isLoaderGone` check in `updateMessages` (`git show 86034952d6:app/lib/methods/updateMessages.ts`). Shortest path for `LoaderGoneNeverWrites`: 1. you tap the load-more row; 2. you tap Clear cache; 3. Clear cache resets the database; 4. the server answers the history request; 5. the history request writes its page with no load-more row stored. For `StoredLoaderWrittenOnce`: 1. you tap the load-more row; 2. a stream message or missed-messages sync arrives that updates the message the row was generated from; 3. the server answers; 4. that write runs and destroys the row; 5. the history request writes and destroys it again.
- `guard-before-write` (`LoaderGoneNeverWrites`): the check reads whether the row was stored when the server answered, not inside `db.write`, as a `getMessageById(loaderItem.id)` before `db.write` would. Another write can destroy the row between the read and the write.
- `guard-always-skips` (`StoredLoaderWrittenOnce`): `updateMessages` returns 0 even when the row is stored.
- `loader-not-destroyed` (`StoredLoaderWrittenOnce`): the page is written without `loaderItem.prepareDestroyPermanently()`.
- `empty-next-chunk-ignores-store` (`StoredLoaderWrittenOnce`): the empty `loadNextMessages` answer (`update: [], remove: [{ _id: args.loaderItem.id }]`) destroys the row without finding it in `allMessagesRecords`.

Recorded runs (one `it` each in the harness; the trace files go to the `conformance/` folder of the tool output). Each run also asserts which message ids are stored after each write, because the model tracks only the load-more row: a write that destroys the row but stores no page still counts as `wrote` in the model.

- `page`: one request writes its page and destroys the row.
- `double-request`: two requests for the same row; the first writes, and the second (an empty `loadNextMessages` answer) writes nothing.
- `reset-then-answer`: Clear cache resets the database while the request is fetching, then the request writes nothing. This is the bug the fix closes.
- `reset-aborts-queued`: the reset aborts a write queued behind it, the room sync stores the row again, and a second request fills that gap.
- `other-write`: a stream write destroys the row first, and the request writes nothing.

## Reading a result

Read every model result with `/statechart`, on a copy of `model/LoadMoreAfterClearCache.tla`, its `.cfg` and `model/LoadMoreAfterClearCache.view.ts` in `.scratch/` or a `mktemp -d`. For each broken rule it gives the shortest path as numbered steps in this model's words: "you tap the load-more row", "the server answers the history request", "you tap Clear cache", "Clear cache resets the database", "the room sync writes the newest messages", "a stream message or missed-messages sync arrives", "the history request writes". To see the code before the fix, replace `ELSE IF IsLoaderGone(r)` with `ELSE IF FALSE` in the copy.

Then replay the path against the real code in `app/lib/methods/__tests__/updateMessages.test.ts` (run with `pnpm test app/lib/methods/__tests__/updateMessages.test.ts`), or add a run to the harness that takes the same steps. The write in the path is one `updateMessages` call. In the unit test, what the database holds when it runs is `setRecords('messages', …)`. `writes nothing when the loaderItem it was handed is no longer stored` is the last step of `LoaderGoneNeverWrites` (row not stored, nothing batched). `destroys the loaderItem it was handed` is the stored case of `StoredLoaderWrittenOnce`.

- If the path replays, the bug is in the code: fix the code, mirror the fix in the model, and rerun.
- If a step cannot happen in the code (the model splits one `db.write`, or misses a guard), the model is wrong: fix it to match the code and rerun.
- Never weaken a rule to make it pass.

For a run that does not conform, read its `.out` file. Then decide against the code which side is wrong:

- the recording: the harness observes a variable wrongly, or drives a step the app never takes;
- the model: a step of the code that the model does not have;
- the code: a behavior change that breaks a rule.

## Changing the verified code on purpose

Mirror the change in the model. Each action is named after the code it mirrors, and each guard carries its `file:line`:

- `UpdateMessages` (with `IsLoaderGone` and `DestroyLoader` for `loaderItem.prepareDestroyPermanently()` and the loader filters);
- `HistoryRequested` (the saga's `getMessageById(loaderId)` and `getMoreMessages`);
- `ServerAnswers` (the `sdk.get` history call in `load()` or `getNextMessages`, which then calls `updateMessages` and queues its `db.write`; `emptyNextChunk` is the empty `loadNextMessages` answer);
- `ClearCacheStarts` and `UnsafeResetDatabase` (`clearCache`);
- `RoomResyncQueued` and `RoomResyncWrites` (the `loadMessagesForRoom` call without a `loaderItem` after `selectServerRequest`);
- `OtherWriteQueued` and `OtherWriteRuns` (any `updateMessages` call without a `loaderItem` whose update holds the message the row was generated from, such as `loadMissedMessages` or a stream message).

Then:

1. Update the `file:line` comments in the model.
2. Update the `ANCHORS` in `check.sh` to the new lines.
3. Update any mutant whose text moved.
4. If the change adds a path through `updateMessages`, add a recorded run to the harness.

## Scope and assumptions

- Bounds: one Room, one load-more row, two requests for it, one Clear cache, one room sync after it (which stores the row again or not), one other write that destroys the row, and every order of these. A pass covers this model, not more rows or Rooms.
- Two requests for one row run concurrently in the model, though `watchHistoryRequests` takes them one at a time from an `actionChannel` and reads the row again before each. The model is a superset of the saga.
- One `db.write` is one step, including `Encryption.decryptMessages` inside it. These are not modeled, because they decide what the page holds, not whether it is written:
  - `getSubscriptionByRoomId` before the write;
  - the `getMessageById(lastMessage._id)` reads in `loadMessagesForRoom` and `loadNextMessages`;
  - the new load-more row that a page can carry for the next gap.
- `load()` writes from inside the request only when `!args.loaderItem`, so a request with a row writes once, at the end. A `MORE` or `PREVIOUS_CHUNK` request whose server answer is empty writes nothing and leaves the row. That path makes no write, so neither rule applies to it.
- The model's room sync stores the row again only when no row is stored. In the model, the sync runs only after the reset and before any request can store the row, so a sync that meets a stored row with the same id is not reachable.
- Conformance drives the real `updateMessages` only. The harness itself takes the place of the saga's `getMessageById` read, the server answers, and `clearCache`'s `db.write(() => db.unsafeResetDatabase())`. The fake database returns every stored message for each query, runs writes one at a time in the order the test asks, and rejects the writes queued behind a reset, as WatermelonDB's `_abortPendingWork` does.
- Not covered: threads and thread messages written in the same batch, the Room list UI and `roomHistoryUiLoaderPush`/`Pop`, switching to another workspace (`database.active` changes), and what the server returns.

## Coverage record

| Code (look up by name)                                                                                                                                  | Model                                                                                   | Harness                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `app/lib/methods/updateMessages.ts`: `updateMessages` (`db.write`, `allMessagesRecords`, `isLoaderGone`, `loadersToDelete`, `msgsToDelete`, `db.batch`) | `UpdateMessages`, `IsLoaderGone`, `DestroyLoader`, `OtherWriteRuns`, `RoomResyncWrites` | the real function, in every run                    |
| `app/lib/methods/loadMessagesForRoom.ts`: `load` (the write guarded by `!args.loaderItem`), `loadMessagesForRoom`                                       | `ServerAnswers`, `UpdateMessages`, `RoomResyncQueued`, `RoomResyncWrites`               | the `updateMessages` arguments of a page or resync |
| `app/lib/methods/loadNextMessages.ts`: `loadNextMessages` (both `updateMessages` calls)                                                                 | `ServerAnswers` (`page`, `emptyNextChunk`), `UpdateMessages`                            | the `updateMessages` arguments of both answers     |
| `app/lib/methods/getMoreMessages.ts`: `getMoreMessages`                                                                                                 | `HistoryRequested`                                                                      | `historyRequested`                                 |
| `app/sagas/room.ts`: `watchHistoryRequests`                                                                                                             | `HistoryRequested` (requires the row stored)                                            | `historyRequested`                                 |
| `app/lib/methods/clearCache.ts`: `clearCache`; `@nozbe/watermelondb` `Database.unsafeResetDatabase` (`_abortPendingWork`)                               | `ClearCacheStarts`, `UnsafeResetDatabase`, `queue`                                      | `clearCacheStarts`, the fake `unsafeResetDatabase` |

Sync commit: `13f38f5b92`. Move the sync commit forward only after you confirm, by reading the covered code at the new commit, that the model still describes it and `check.sh` passes there.
