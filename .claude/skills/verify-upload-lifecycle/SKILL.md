---
name: verify-upload-lifecycle
description: Model-checks the upload lifecycle behind the Temp upload message of a sent file (performUpload, createUploadRecord, cancelUpload, settleUpload, settleInactiveUploads, removeOnMessageArrival, the upload queue in app/lib/methods/sendFileMessage/utils.ts, rooms.media and rooms.mediaConfirm in sendFileMessageV2) over every order of a first send, Try again or the same file sent again, one Cancel/Remove whose delete is still pending, opening the Room, server answers that succeed, fail or are lost after posting, and the message arriving early or late. Use before merging a change to those files, to the Upload record, or to the UploadStatus Cancel/Try again controls, or when a Temp upload message keeps spinning, comes back after Remove, shows Try again for a file the Room already shows, a failed upload loses its Try again, a retry posts the file twice, a send of a file just removed does nothing, or removing an old row stops a new send of the same file.
metadata:
  covers:
    - app/lib/methods/sendFileMessage/performUpload.ts
    - app/lib/methods/sendFileMessage/utils.ts
    - app/lib/methods/sendFileMessage/sendFileMessageV2.ts
    - app/lib/methods/sendFileMessage/fileMessage.ts
    - app/views/RoomView/List/hooks/useUploadStatus.ts
    - app/views/RoomView/List/hooks/usePendingUploads.ts
    - app/containers/message/components/UploadStatus.tsx
  check: $SKILL_DIR/check.sh
  sync: 3092fef3be6813e0c2775f36bcb84ce2263e95bc
---

# Verify the upload lifecycle

A TLA+ model of one file sent to one Room, checked with everystate (a TLA+ model checker that needs no Java). It covers every order of these events:

- the first send (attempt `A`);
- a second attempt `B`: Try again on a failed Temp upload message, or the same file sent again from the composer;
- one Cancel/Remove (`cancelUpload`) on whichever row is shown, with its record delete as a separate step;
- opening the Room, which runs `settleInactiveUploads` once;
- answers from `rooms.media` (file id or failure) and `rooms.mediaConfirm` (posted, failed, or posted with the answer lost);
- the message arriving in the local database at any time, before or after the 5 s wait in `waitForFileMessage`.

A Jest test drives the real `sendFileMessageV2` and `cancelUpload` through six runs, records one JSON line per model step through its mocks, and `everystate conform` checks that each run is a behaviour of the model.

## Run it

From the repo root:

```sh
.claude/skills/verify-upload-lifecycle/check.sh
```

At the sync commit it prints `HOLDS` for the invariants (57,313 distinct states, about 3 s) and `CONFORMS` for six recorded runs. It exits 0 in about 9 s wall clock. It stops at 60 s and exits 3; a stopped check certifies nothing.

After you change the model, also run:

```sh
.claude/skills/verify-upload-lifecycle/mutants.sh    # every mutant must print CAUGHT, noCancelCheckInCatch and reopenSkipsPendingRemoval print EQUIVALENT
.claude/skills/verify-upload-lifecycle/liveness.sh   # EventuallySettles, on demand
```

The checker is pinned: `pnpm dlx everystate@0.4.6`. Read every result, broken rule or chart, with `/statechart` on `model/UploadLifecycle.tla`.

## Rules

In `model/UploadLifecycle.cfg`. All hold at the sync commit with `MaxCancels = 1`.

| Rule                                  | Sentence                                                                                                                                                                      | Harm when broken                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `NoStuckProgress`                     | Once nothing is uploading, settling or cancelling, a Temp upload message on screen always shows Try again, never a progress bar that no upload drives.                        | The user waits forever and only has Cancel.        |
| `RemovedStaysGone`                    | After you tap Cancel or Remove and nothing else is running, the Temp upload message is gone, unless a send of the same file took it over afterwards.                          | A removed upload comes back.                       |
| `OnlyOwnRowCancels`                   | A running upload stops only because you tapped Cancel on its own Temp upload message, never because you removed an older one of the same file.                                | A new send vanishes when you remove its old row.   |
| `RetryNeverRepostsShownFile`          | Try again on a file whose message the Room already shows never posts the file again, even right after Remove.                                                                 | The Room shows the file twice.                     |
| `FailedSendShowsTryAgain`             | A send or retry that fails while you did not cancel it leaves a Temp upload message with Try again, even when you started it while Remove was still deleting the same upload. | A failed send disappears silently.                 |
| `FailedUploadKeptUntilShownOrRemoved` | The app never takes away a failed upload's Try again unless you removed it or the Room shows that upload's file.                                                              | The user loses the only way to resend.             |
| `FailedRowHasNoRunningUpload`         | A Temp upload message that shows Try again is not owned by a running upload of that file.                                                                                     | Try again shows while the file is still uploading. |

Liveness, in `model/Liveness.cfg` (run by `liveness.sh`, not by `check.sh`): `EventuallySettles`, every upload, Cancel and Room settle the app starts eventually finishes. It holds.

## Who a Cancel or Remove stops

An attempt starts in the queue (`performUpload.ts:92`) before it has a record: it may still be making a video thumbnail while an older failed row of the same file is on screen. `createUploadRecord` looks the record up, checks whether its file is already shown, and resets, deletes or inserts it in one write (`utils.ts:248-259`); the reset or insert sets `ownsRecord` in that write. `cancelUpload` cancels only the queued attempt that owns the record (`utils.ts:50-53`), and its delete skips a record a running upload owns by the time the delete is written (`utils.ts:57`). So Remove on an old failed row removes that row, and a new send of the same file goes on and gets its own row.

The delete is written after the tap, so a send or Try again of the same file can start inside that write. `createUploadRecord` awaits that pending removal before its write (`utils.ts:246`, `recordRemovals`), and a Try again that then finds no record returns without uploading (`utils.ts:224`): its row was removed. A delete tapped while the claim write runs waits behind it and finds the record claimed.

`performUpload` reads the active database when the send starts (`performUpload.ts:93?`), so switching to another workspace while a video thumbnail is made keeps the row in the sending workspace. That switch changes nothing the model tracks; only the mutant `claimOnActiveDatabase` takes a claim made in the other workspace (`ClaimInOtherWorkspace`). The write runs on the database the Room reads (`getCurrentDatabase`). Switching workspace and back opens a new `Database` object for the same file, which does not see deletes made through the old one; when that happens while the claim write runs, the write stops before changing anything and the claim runs again on the new database, awaiting any pending removal first (`utils.ts:253-255`, `:275-277`). The model takes that rerun once (`ClaimSeesReopenedDatabase`), so a Remove tapped during the first claim write can land before the second.

`app/lib/methods/sendFileMessage/__tests__/uploadLifecycle.test.ts` replays each of these orders against the real code. The model treats each tap as landing any time; on a device the window is the length of a database write. For a video, `makeVideoThumbnail` (`performUpload.ts:106`) runs before the claim and widens it.

## Telling a bug from a modeling error

Take the shortest path `/statechart` prints and replay it against the real code, step by step, with the conformance test's mocks (`__tests__/uploadLifecycle.conform.test.ts`): hold the fake database's `find` and `write` to force the order.

- Every step is something the code and the server can do in that order → bug. Report it in steps with `file:line` and the rule's harm.
- A step the code can't take (a guard the model lacks, two steps the code runs without yielding) → fix the model and cite the line. Never weaken a rule to make the code pass.

`DRIFT` from `check.sh` means a recorded run left the model: open the `conform-<run>.log` it names. The log shows the first observation no model step produces. Decide against the code whether the recorder, the model or the code is wrong.

## Changing the verification

When a change to the covered code is intended, update the action that models it in `model/UploadLifecycle.tla` and its `file:line` comment, then rerun `check.sh` and `mutants.sh`. Add a mutant (a `Mutant = "<name>"` branch on the guard, plus its name in `mutants.sh`) for any new guard. Keep the model small: at 57,313 states it runs in about 3 s; past about 100,000 states, split it instead of adding to it.

## Model in brief

`model/UploadLifecycle.tla`:

- `queue` is `uploadQueue[uploadPath]` (`utils.ts:17`): `"A"`, `"B"` or `"none"`. `Cancelled(a)` is `isAttemptCancelled` (`utils.ts:39`), `End(a)` is `endUploadAttempt` (`utils.ts:41-45`).
- `rowGen`, `rowLive`, `rowError`, `rowFileId` are the Upload record. Each insert is a new generation; an attempt, Cancel or Room settle writes through the record object it holds, and `writeToCurrentUploadRecord` skips a deleted object (`utils.ts:86`). That is `Live(g)`.
- `posted` is what the server posted; `arrived` is what the local database holds.
- `pc` is each attempt's place in `performUpload`; `cancelPc` and `sPc` are Cancel's and the Room settle's.
- `InClaimWrite(a)` is an attempt inside `createUploadRecord`'s write (`pc` `reset`, `destroyExisting` or `insert`): no other write to the record runs meanwhile.
- `owns` is `attempt.ownsRecord`. `tapCancelled` holds the attempts a Cancel stopped while they owned the record; `removedUnclaimed` is true from a Cancel until the next claim.
- `awaited` is the Cancel count an attempt saw pending when it read `recordRemovals` (`utils.ts:246`); it waits until that removal is written.
- `ClaimInOtherWorkspace(a)` is enabled only under the mutant `claimOnActiveDatabase`: the claim finds no record in the other workspace and inserts there, so `ref[a] = -1` and no later write of that attempt reaches the Room's record.
- `workspaceReopened` is true once a claim write saw the database reopened and started over (`utils.ts:253-255`, `:275-277`); the model allows it once.
- `lastAction`, `retryOnShown`, `droppedFailure`, `lostFailure` are history the rules read.

Steps the model joins into one: the `findUploadRecord` and `hasFileMessage` reads (`utils.ts:249-252`); the claim write and `performUpload` resuming after `createUploadRecord`, which only microtasks separate, so no tap lands between them; the file id write and the `isCancelled` check right after it (`utils.ts` `saveUploadedFile`, `performUpload.ts:137`); the two `isCancelled` checks around `mediaCacheSeed.place` (`performUpload.ts:119`, `:131`); the last write of an attempt and its `endUploadAttempt` (`performUpload.ts:142-144`, `:164-168`); the Room's fetch and its `isUploadActive` filter (`utils.ts:128`).

## Coverage

Sync commit: `3092fef3be6813e0c2775f36bcb84ce2263e95bc` (also `metadata.sync`). Line numbers are at that commit; find functions by name if lines moved. To list what changed since the model last matched the code:

```sh
git diff 3092fef3be6813e0c2775f36bcb84ce2263e95bc -- app/lib/methods/sendFileMessage/performUpload.ts app/lib/methods/sendFileMessage/utils.ts app/lib/methods/sendFileMessage/sendFileMessageV2.ts app/lib/methods/sendFileMessage/fileMessage.ts app/views/RoomView/List/hooks/useUploadStatus.ts app/views/RoomView/List/hooks/usePendingUploads.ts app/containers/message/components/UploadStatus.tsx
```

| Code                                                                                                                                                                                                                                                                         | What the model covers                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `performUpload.ts` `performUpload`, `removeOnMessageArrival`                                                                                                                                                                                                                 | queue check and attempt start, record creation and its claim, every `isCancelled` return, upload, file id save, confirm, delete on message arrival guarded by `!isCancelled()`, the catch that settles or returns, `endUploadAttempt` |
| `utils.ts` `beginUploadAttempt`, `isAttemptCancelled`, `endUploadAttempt`, `cancelUpload`, `writeToCurrentUploadRecord`, `destroyUploadRecord`, `settleUpload`, `settleInactiveUploads`, `saveUploadedFile`, `createUploadRecord`, `resetUploadRecord`, `insertUploadRecord` | as cited in the model                                                                                                                                                                                                                 |
| `sendFileMessageV2.ts`                                                                                                                                                                                                                                                       | `rooms.media` answer and `rooms.mediaConfirm` posted, failed, or posted with a lost answer                                                                                                                                            |
| `fileMessage.ts` `waitForFileMessage`, `hasFileMessage`                                                                                                                                                                                                                      | resolves true once the message is stored, false with no file id or after the wait                                                                                                                                                     |
| `useUploadStatus.ts`, `UploadStatus.tsx`                                                                                                                                                                                                                                     | Try again only on a failed record, Cancel/Remove on any shown record, Try again calls `sendFileMessage(..., isRetry = true)`                                                                                                          |
| `usePendingUploads.ts` `useSettleInactiveUploads`                                                                                                                                                                                                                            | opening the Room runs `settleInactiveUploads` once                                                                                                                                                                                    |

Move the sync commit forward, here and in `metadata.sync`, only after you have read the covered code at the new commit and confirmed the model still describes it (or updated the model and rerun `check.sh` and `mutants.sh`). Then update the line numbers.

## Mutants

`mutants.sh` reruns the invariants once per mutant. Each must be caught:

- `endAnyAttempt`: `endUploadAttempt` drops the queue entry of a newer attempt (`utils.ts:42`) → `OnlyOwnRowCancels`.
- `destroyWithoutCancelCheck`: `removeOnMessageArrival` deletes even when cancelled (`performUpload.ts:62`) → `FailedUploadKeptUntilShownOrRemoved`.
- `settleIgnoresFileIdChange`: `settleUpload` ignores that the file id changed while it waited (`utils.ts:111`) → `FailedUploadKeptUntilShownOrRemoved`.
- `settleWithoutCanSettle`: `settleUpload` ignores `canSettle` (`utils.ts:111`) → `FailedRowHasNoRunningUpload`.
- `cancelKeepsQueue`: `cancelUpload` keeps the queue entry of the attempt it cancels (`utils.ts:51`) → `RemovedStaysGone`.
- `retryIgnoresShownFile`: `createUploadRecord` skips the `hasFileMessage` check (`utils.ts:250-252`) → `RetryNeverRepostsShownFile`.
- `noAwaitRemoval`: `createUploadRecord` looks the record up without awaiting the pending removal (`utils.ts:246`) → `FailedSendShowsTryAgain`.
- `retryInsertsWithoutRecord`: Try again that finds no record inserts one and uploads (`utils.ts:224`) → `RetryNeverRepostsShownFile`.
- `cancelAnyAttempt`: `cancelUpload` cancels the queued attempt even when it does not own the record (`utils.ts:50`) → `OnlyOwnRowCancels`.
- `removeClaimedRow`: `cancelUpload` deletes a record a running upload claimed after the tap (`utils.ts:57`) → `FailedSendShowsTryAgain`.
- `claimOutsideWrite`: other writes may run between the lookup and the claim, as when they were separate writes (`utils.ts:248-259`) → `FailedSendShowsTryAgain`.
- `claimOnActiveDatabase`: `performUpload` reads `database.active` at the claim instead of at the send's start (`performUpload.ts:93?`), so after switching to another workspace the row is created there → `FailedSendShowsTryAgain`.

`noCancelCheckInCatch` (drop `performUpload.ts:146`) is equivalent: `settleUpload` checks `canSettle` inside its write (`utils.ts:111`) and `performUpload.ts:160` returns when cancelled, so no Upload record changes. Only the wasted 5 s wait differs.

`reopenSkipsPendingRemoval` (the rerun at `utils.ts:261` skips awaiting `recordRemovals`) is equivalent in this model: with one database, the claim write and the Remove's delete are serialized either way, and the attempt starting over owns nothing yet, so the delete removes only the old row. On a device the two writes run on different `Database` objects after a reopen, which the model does not have.

## Not covered

- `sendFileMessage` (servers below 6.10, `rooms.upload` posts with the upload): the model posts only on `rooms.mediaConfirm`.
- The conformance test's fake `database.write` runs each write at once, so no recorded run puts the Remove's delete write after a claim write; only the model checks that order. Its `removed-old-row` run covers the delete landing first.
- A second Cancel/Remove tapped while the first delete is still pending: `TapCancel` waits for `cancelPc = "idle"`.
- More than one Cancel/Remove (`MaxCancels = 1`; 2 gives 143,841 states and every rule still holds), more than two attempts, more than one Room open, two files, two Rooms, threads (`tmid`).
- Switching workspace and coming back, beyond the claim starting over once: the model keeps one database, so it has no writes through the old `Database` object running beside writes on the new one, no `getCurrentUploadRecord` re-finding the record by id, and no reopen after the recheck at `utils.ts:253` passed while the reset or insert is still being written. `app/lib/methods/sendFileMessage/__tests__/uploadWorkspaceSwitch.test.ts` covers the claim re-run against the real code.
- The `!isCancelled()` guard at `performUpload.ts:62`: within one database `Live(g)` already skips a cancelled upload's delete in most orders, so its mutant is caught only through `settleInactiveUploads`.
- Progress writes (`createProgressWriter`), the progress value, encryption (`Encryption.encryptFile`, the `e2e` confirm), the app being killed mid-upload.
- The media cache seed (`seedSentMediaCache.ts`, `stageMediaFile`/`placeStagedMediaFile`/`discardStagedMediaFile` in `handleMediaDownload.ts`) and the video thumbnail cache (`videoThumbnail.ts`): their effect on the record is only `cachedFileUri`, which no rule reads.
- How the list merges Temp upload messages with stored messages (`mergePendingMessages`, `uploadToTempMessage`), and the composer refusing attachments with `canUpload` false.
- A failed Temp upload message next to its own sent message, when the message arrives after the 5 s wait: the code accepts it, and Try again then removes the record without posting (`utils.ts:250-252`, `:225-232`). No rule forbids it.
