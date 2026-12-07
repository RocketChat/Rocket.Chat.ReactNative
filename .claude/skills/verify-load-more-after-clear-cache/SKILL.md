---
name: verify-load-more-after-clear-cache
description: Model-checks how a load-more history request (watchHistoryRequests in app/sagas/room.js, getMoreMessages, loadMessagesForRoom and loadNextMessages with a loaderItem) writes its page through updateMessages, over every order of the server answer, Clear cache resetting the database (clearCache), a room sync after the reset that may store a load-more row with the same id again, a stream message or missed-messages sync that destroys the row, and a second request for the same row. Use before merging a change to updateMessages, the history loaders, clearCache or the history saga, or when messages loaded through "Load older"/"Load newer" show up after Clear cache without their load-more row, "Load newer" joins old messages and the Room jumps to the newest message, or a load-more row is destroyed twice or never.
metadata:
  covers:
    - app/lib/methods/updateMessages.ts
    - app/lib/methods/loadMessagesForRoom.ts
    - app/lib/methods/loadNextMessages.ts
    - app/lib/methods/getMoreMessages.ts
    - app/lib/methods/clearCache.ts
    - app/sagas/room.js
  check: $SKILL_DIR/check.sh
---

# Verify load more after Clear cache

One tla-ts model, `model/loadMoreAfterClearCache.ts`, checked by TLC over every order of its events. It holds one Room with one load-more row (a `messages` record whose `t` is in `MESSAGE_TYPE_ANY_LOAD`, id `generateLoadMoreId(...)`), stored at the start, and two history requests (`r1`, `r2`) that each start from that row, the way `watchHistoryRequests` starts one after `getMessageById(loaderId)` finds it.

Every WatermelonDB write is one step. `updateMessages` runs inside `db.write`, and WatermelonDB runs writes one at a time in the order they were queued, so its read of `allMessagesRecords`, the `isLoaderGone` check and the `db.batch` cannot interleave with Clear cache or another write. The model keeps that queue as `writeQueue`. Clear cache queues `db.write(() => db.unsafeResetDatabase())`; when the reset runs, WatermelonDB's `_abortPendingWork` rejects every write queued behind it (stage `aborted`), and a write queued after the reset runs normally on the empty database.

## Rules

| Rule                      | Plain sentence                                                                                                                                                                 | Harm when broken                                                                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loaderGoneNeverWrites`   | A request handed a `loaderItem` never writes messages once no load-more row with that id is stored, whether Clear cache reset the database or another write destroyed the row. | After Clear cache, a page of old messages lands in the empty Room with no load-more row around it; a later "Load newer" joins them and the Room jumps to the newest message. |
| `storedLoaderWrittenOnce` | A request whose load-more row is still stored at its write writes its page and destroys the row in that same write, and no stored row is destroyed by more than one write.     | The row never goes away (the history spinner or row stays), the page is dropped, or two writes both act on one gap and duplicate its page.                                   |

The row is identified by id, as `isLoaderGone` compares `record.id === loaderItem.id`. After Clear cache, the room sync (`loadMessagesForRoom` without a `loaderItem`) can store a row with the same id again, because `generateLoadMoreId` derives it from the same last message. A request that then writes, holding the old `loaderItem`, fills the same gap and destroys the new row, which is correct: both rules treat it as the same row. `loaderRemovals` restarts at 0 when the reset wipes the row and when the sync stores it again.

TLC also checks `NoDeadlock`: every state where nothing can happen has no queued write and no request in flight (`allWritesSettled`).

## When to run it

Run it when a diff touches a file in `metadata.covers`, adds another caller of `updateMessages` with a `loaderItem`, another `unsafeResetDatabase`, or changes how `MESSAGE_TYPE_ANY_LOAD` or `generateLoadMoreId` build the load-more row. Look functions up by name; line numbers move.

## Run

From the repo root:

```sh
.claude/skills/verify-load-more-after-clear-cache/check.sh
```

or `verify-gate run verify-load-more-after-clear-cache`, which runs the same script and records the pass. It pins `tla-ts@0.0.10` through `pnpm dlx`, needs Java for TLC, and takes about 2 seconds (7 TLC runs in parallel, each `-workers auto`; about 4,000 states each). It exits 0 only when every line is `PASS` or `CAUGHT`. It prints, in this order:

- `DRIFT` lines: a code line the model mirrors (the `ANCHORS` in `check.sh`) is gone or moved. Also checked: the `isLoaderGone` check sits right after the `allMessagesRecords` query inside `db.write`; `loadMessagesForRoom.ts` and `loadNextMessages.ts` each call `updateMessages` exactly twice; and, when `node_modules` is installed, WatermelonDB's `unsafeResetDatabase` still calls `_abortPendingWork`. A `DRIFT` means: read the change, mirror it in the model if it changes behavior, then update the anchor.
- `PASS current code`: the model of the current code, with both rules, has no violation.
- `CAUGHT mutant …`: each mutant is the model with one change that the rules must catch, checked with only its target rule exported. `MISSED` means a rule stopped guarding what it claims; `STALE` means a mutated line is gone from the model, so update the mutant text.

Mutants:

- `no-loader-guard` (both rules): the code before the fix, with the `isLoaderGone` check removed from `updateMessages` (`git show 86034952d6:app/lib/methods/updateMessages.ts`). Shortest path for `loaderGoneNeverWrites`: 1. you tap the load-more row; 2. you tap Clear cache; 3. Clear cache resets the database; 4. the server answers the history request; 5. the history request writes its page with no load-more row stored. For `storedLoaderWrittenOnce`: 1. you tap the load-more row; 2. a stream message or missed-messages sync arrives that updates the message the row was generated from; 3. the server answers; 4. that write runs and destroys the row; 5. the history request writes and destroys it again.
- `guard-before-write` (`loaderGoneNeverWrites`): the check reads whether the row was stored when `updateMessages` was called, not inside `db.write`, as a `getMessageById(loaderItem.id)` before `db.write` would. Clear cache can reset between the read and the write.
- `guard-always-skips` (`storedLoaderWrittenOnce`): `updateMessages` returns 0 even when the row is stored.
- `loader-not-destroyed` (`storedLoaderWrittenOnce`): the page is written without `loaderItem.prepareDestroyPermanently()`.
- `empty-next-chunk-ignores-store` (`storedLoaderWrittenOnce`): the empty `loadNextMessages` answer (`update: [], remove: [{ _id: args.loaderItem.id }]`) destroys the row without finding it in `allMessagesRecords`.

## Reading a result

Read every result with `/statechart`, on a copy of `model/loadMoreAfterClearCache.ts` and `model/loadMoreAfterClearCache.view.ts` in `.scratch/` or a `mktemp -d`. It gives each broken rule's shortest path as numbered steps in this model's words: "you tap the load-more row", "the server answers the history request", "you tap Clear cache", "Clear cache resets the database", "the room sync writes the newest messages", "a stream message or missed-messages sync arrives", "the history request writes". The full graph is over the chart budget, so on a failure it draws only the bug paths. To see the code before the fix, delete the `if (isLoaderGone(r)) { … }` block in the copy.

Then replay the path against the real code in `app/lib/methods/updateMessages.test.ts` (run with `pnpm test -c ~/.config/jest/rocketchat.config.js app/lib/methods/updateMessages.test.ts`). The write in the path is one `updateMessages` call; what the database holds when it runs is `setRecords('messages', …)`. `writes nothing when the loaderItem it was handed is no longer stored` is the last step of `loaderGoneNeverWrites` (row not stored, nothing batched); `destroys the loaderItem it was handed` is the stored case of `storedLoaderWrittenOnce`. If the path replays, the bug is in the code: fix the code, mirror the fix in the model, and rerun. If a step cannot happen in the code (the model splits one `db.write`, or misses a guard), the model is wrong: fix it to match the code and rerun. Never weaken a rule to make it pass.

## Changing the verified code on purpose

Mirror the change in the model. Each model function is named after the code it mirrors: `updateMessages` (with `isLoaderGone` and `destroyLoader` for `loaderItem.prepareDestroyPermanently()` and the loader filters), `historyRequested` (the saga's `getMessageById(loaderId)` and `getMoreMessages`), `serverAnswers` (the `sdk.get` history call in `load()` or `getNextMessages`; `emptyNextChunk` is the empty `loadNextMessages` answer), `clearCacheStarts` and `unsafeResetDatabase` (`clearCache`), `roomResyncQueued` and `roomResyncWrites` (the `loadMessagesForRoom` call without a `loaderItem` after `selectServerRequest`), and `otherWriteQueued` and `otherWriteRuns` (any `updateMessages` call without a `loaderItem` whose update holds the message the row was generated from, such as `loadMissedMessages` or a stream message). Then update the `ANCHORS` in `check.sh` to the new lines, and update any mutant whose text moved.

## Scope and assumptions

- Bounds: one Room, one load-more row, two requests for it, one Clear cache, one room sync after it (which stores the row again or not), one other write that destroys the row, and every order of these. A pass covers this model, not more rows or Rooms.
- Two requests for one row run concurrently in the model, though `watchHistoryRequests` takes them one at a time from an `actionChannel` and reads the row again before each. The model is a superset of the saga.
- One `db.write` is one step, including `Encryption.decryptMessages` inside it. `getSubscriptionByRoomId` before the write, the `getMessageById(lastMessage._id)` reads in `loadMessagesForRoom` and `loadNextMessages`, and the new load-more row a page may carry for the next gap are not modeled: they decide what the page holds, not whether it is written.
- `load()` writes from inside the request only when `!args.loaderItem`, so a request with a row writes once, at the end. A `MORE` or `PREVIOUS_CHUNK` request whose server answer is empty writes nothing and leaves the row; that path makes no write, so neither rule speaks about it.
- Not covered: threads and thread messages written in the same batch, the Room list UI and `roomHistoryUiLoaderPush`/`Pop`, switching to another workspace (`database.active` changes), and what the server returns.

## Coverage record

| Code (look up by name)                                                                                                                                  | Model                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `app/lib/methods/updateMessages.ts`: `updateMessages` (`db.write`, `allMessagesRecords`, `isLoaderGone`, `loadersToDelete`, `msgsToDelete`, `db.batch`) | `updateMessages`, `isLoaderGone`, `destroyLoader`, `otherWriteRuns`, `roomResyncWrites` |
| `app/lib/methods/loadMessagesForRoom.ts`: `load` (the write guarded by `!args.loaderItem`), `loadMessagesForRoom`                                       | `serverAnswers`, `updateMessages`, `roomResyncQueued`, `roomResyncWrites`               |
| `app/lib/methods/loadNextMessages.ts`: `loadNextMessages` (both `updateMessages` calls)                                                                 | `serverAnswers` (`page`, `emptyNextChunk`), `updateMessages`                            |
| `app/lib/methods/getMoreMessages.ts`: `getMoreMessages`                                                                                                 | `historyRequested`                                                                      |
| `app/sagas/room.js`: `watchHistoryRequests`                                                                                                             | `historyRequested` (requires the row stored)                                            |
| `app/lib/methods/clearCache.ts`: `clearCache`; `@nozbe/watermelondb` `Database.unsafeResetDatabase` (`_abortPendingWork`)                               | `clearCacheStarts`, `unsafeResetDatabase`, `writeQueue`                                 |

Sync commit: `de2c5d662b`. Move the sync commit forward only after you confirm, by reading the covered code at the new commit, that the model still describes it and `check.sh` passes there.
