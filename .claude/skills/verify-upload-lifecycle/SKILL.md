---
name: verify-upload-lifecycle
description: Model-checks the upload lifecycle behind the Temp upload message of a sent file (performUpload, createUploadRecord, cancelUpload, settleUpload, settleInactiveUploads, removeOnMessageArrival, the upload queue in app/lib/methods/sendFileMessage/utils.ts, rooms.media and rooms.mediaConfirm in sendFileMessageV2) over every order of a first send, Try again or the same file sent again, one Cancel/Remove whose delete is still pending, opening the Room, server answers that succeed, fail or are lost after posting, and the message arriving early or late. Use before merging a change to those files, to the Upload record, or to the UploadStatus Cancel/Try again controls, or when a Temp upload message keeps spinning, comes back after Remove, shows Try again for a file the Room already shows, a failed upload loses its Try again, a retry posts the file twice, or a send of a file just removed does nothing.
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
  sync: ba29dce70ea131d721de784fe9f64d3938860b05
---

# Verify the upload lifecycle

A TLA+ model of one file sent to one Room, checked with everystate (a TLA+ model checker that needs no Java). It covers every order of these events:

- the first send (attempt `A`);
- a second attempt `B`: Try again on a failed Temp upload message, or the same file sent again from the composer;
- one Cancel/Remove (`cancelUpload`), with its record delete as a separate step;
- opening the Room, which runs `settleInactiveUploads` once;
- answers from `rooms.media` (file id or failure) and `rooms.mediaConfirm` (posted, failed, or posted with the answer lost);
- the message arriving in the local database at any time, before or after the 5 s wait in `waitForFileMessage`.

A Jest test drives the real `sendFileMessageV2` and `cancelUpload` through five runs, records one JSON line per model step through its mocks, and `everystate conform` checks that each run is a behaviour of the model.

## Run it

From the repo root:

```sh
.claude/skills/verify-upload-lifecycle/check.sh
```

At the sync commit it prints `HOLDS` for the invariants (40,988 distinct states, about 1 s), `FINDING` for each of the two known findings below, and `CONFORMS` for five recorded runs. It exits 0 in about 15 s wall clock. It stops at 60 s and exits 3; a stopped check certifies nothing.

After you change the model, also run:

```sh
.claude/skills/verify-upload-lifecycle/mutants.sh    # every mutant must print CAUGHT, noCancelCheckInCatch prints EQUIVALENT
.claude/skills/verify-upload-lifecycle/liveness.sh   # EventuallySettles, on demand
```

The checker is pinned: `pnpm dlx everystate@0.4.6`. Read every result, broken rule or chart, with `/statechart` on `model/UploadLifecycle.tla` (with `model/Findings.cfg` to see the two findings as paths in plain words).

## Rules

In `model/UploadLifecycle.cfg`. All hold at the sync commit with `MaxCancels = 1`.

| Rule                                                | Sentence                                                                                                                                                                           | Harm when broken                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `NoStuckProgress`                                   | Once nothing is uploading, settling or cancelling, a Temp upload message on screen always shows Try again, never a progress bar that no upload drives.                             | The user waits forever and only has Cancel.        |
| `RemovedStaysGone`                                  | After you tap Cancel or Remove and nothing else is running, the Temp upload message is gone.                                                                                       | A removed upload comes back.                       |
| `RetryAloneNeverRepostsShownFile`                   | Try again on a file whose message the Room already shows, without tapping Remove just before, never posts the file again.                                                          | The Room shows the file twice.                     |
| `FailedSendShowsTryAgainUnlessStartedWhileRemoving` | A send or retry that fails while you did not cancel it, and that you did not start while a Remove was still deleting the same upload, leaves a Temp upload message with Try again. | A failed send disappears silently.                 |
| `FailedUploadKeptUntilShownOrRemoved`               | The app never takes away a failed upload's Try again unless you removed it or the Room shows that upload's file.                                                                   | The user loses the only way to resend.             |
| `FailedRowHasNoRunningUpload`                       | A Temp upload message that shows Try again belongs to no running upload of that file (other than a retry still looking up its record).                                             | Try again shows while the file is still uploading. |

Liveness, in `model/Liveness.cfg` (run by `liveness.sh`, not by `check.sh`): `EventuallySettles`, every upload, Cancel and Room settle the app starts eventually finishes. It holds.

## Known findings

`model/Findings.cfg` holds the two full rules; `check.sh` passes only while each still breaks. Both need a tap that lands while Remove's delete of the same Upload record is still being written (a WatermelonDB write). Both were replayed against the real `performUpload` in Jest with a fake database that throws on updating a deleted record, as WatermelonDB does (`Model._setRaw`: "Not allowed to change deleted record").

1. **`FailedSendShowsTryAgain`**: the same file sent again while Remove is deleting it vanishes with no Temp upload message and no error.
   1. You send a file; `createUploadRecord` adds its Upload record (`utils.ts:238`).
   2. You tap Cancel; `cancelUpload` drops the upload from the queue (`utils.ts:47`) and starts deleting the record (`utils.ts:51`).
   3. Before that delete is written, you send the same file to the same Room again; `isUploadActive` is false, so a new attempt starts (`performUpload.ts:87-93`).
   4. The new attempt's `findUploadRecord` still finds the record (`utils.ts:225`).
   5. The delete is written.
   6. `resetUploadRecord` updates the deleted record (`utils.ts:174-188`, no deleted check) and WatermelonDB throws; `uploadRecord` is still null, so `performUpload` rethrows (`performUpload.ts:153-154`) and `sendAttachments`' caller only logs it (`MessageComposer.tsx:156`).
   7. Nothing is uploaded and no Temp upload message is shown.
2. **`RetryNeverRepostsShownFile`**: Try again tapped right after Remove posts a file the Room already shows a second time.
   1. You send a file; `rooms.media` answers, the file id is saved, and `rooms.mediaConfirm` posts the message but its answer is lost (`sendFileMessageV2.ts:41-54`).
   2. `settleUpload` waits 5 s for the message (`fileMessage.ts:50`), it arrives late, and the record is marked failed (`utils.ts:117-121`): the Room shows the file and a Temp upload message with Try again.
   3. You tap Remove; its delete starts (`utils.ts:51`).
   4. Before that delete is written, you tap Try again; the queue is empty, so the retry starts (`performUpload.ts:87-93`).
   5. The delete is written; then the retry's `findUploadRecord` finds no record (`utils.ts:225-226`), so the check that the Room already shows the file (`utils.ts:228`) never runs.
   6. The retry adds a new record (`utils.ts:238`), uploads, and `rooms.mediaConfirm` posts the file again.

The model, the mutants and the replays treat each tap as landing any time; on a device the window is the length of the record delete. For a video, `makeVideoThumbnail` (`performUpload.ts:106`) runs before the lookup and widens the window of finding 2.

When a finding stops breaking, `check.sh` prints `CHANGED` and exits 1: confirm the code fixed it, then move the rule into `UploadLifecycle.cfg`, drop it from `known_findings` in `check.sh` and from this section.

## Telling a bug from a modeling error

Take the shortest path `/statechart` prints and replay it against the real code, step by step, with the conformance test's mocks (`__tests__/uploadLifecycle.conform.test.ts`): hold the fake database's `find` and `write` to force the order.

- Every step is something the code and the server can do in that order → bug. Report it in steps with `file:line` and the rule's harm.
- A step the code can't take (a guard the model lacks, two steps the code runs without yielding) → fix the model and cite the line. Never weaken a rule to make the code pass.

`DRIFT` from `check.sh` means a recorded run left the model: open the `conform-<run>.log` it names. The log shows the first observation no model step produces. Decide against the code whether the recorder, the model or the code is wrong.

## Changing the verification

When a change to the covered code is intended, update the action that models it in `model/UploadLifecycle.tla` and its `file:line` comment, then rerun `check.sh` and `mutants.sh`. Add a mutant (a `Mutant = "<name>"` branch on the guard, plus its name in `mutants.sh`) for any new guard. Keep the model small: at 40,988 states it runs in about a second; past about 100,000 states, split it instead of adding to it.

## Model in brief

`model/UploadLifecycle.tla`:

- `queue` is `uploadQueue[uploadPath]` (`utils.ts:16`): `"A"`, `"B"` or `"none"`. `Cancelled(a)` is `isAttemptCancelled` (`utils.ts:36`), `End(a)` is `endUploadAttempt` (`utils.ts:38-42`).
- `rowGen`, `rowLive`, `rowError`, `rowFileId` are the Upload record. Each insert is a new generation; an attempt, Cancel or Room settle writes through the record object it holds, and `writeToCurrentUploadRecord` skips a deleted object (`utils.ts:79`). That is `Live(g)`.
- `posted` is what the server posted; `arrived` is what the local database holds.
- `pc` is each attempt's place in `performUpload`; `cancelPc` and `sPc` are Cancel's and the Room settle's.
- `lastAction`, `retryOnShown`, `startedWhileRemoving`, `droppedFailure`, `lostFailure` are history the rules read.

Steps the model joins into one: the `findUploadRecord` and `hasFileMessage` reads (`utils.ts:225-228`); a write and the `isCancelled` check right after it (`performUpload.ts:111`, `:141`); the two `isCancelled` checks around `mediaCacheSeed.place` (`performUpload.ts:123`, `:135`); the last write of an attempt and its `endUploadAttempt` (`performUpload.ts:146-148`, `:168-172`); the Room's fetch and its `isUploadActive` filter (`utils.ts:127`).

## Coverage

Sync commit: `ba29dce70ea131d721de784fe9f64d3938860b05` (also `metadata.sync`). Line numbers are at that commit; find functions by name if lines moved. To list what changed since the model last matched the code:

```sh
git diff ba29dce70ea131d721de784fe9f64d3938860b05 -- app/lib/methods/sendFileMessage/performUpload.ts app/lib/methods/sendFileMessage/utils.ts app/lib/methods/sendFileMessage/sendFileMessageV2.ts app/lib/methods/sendFileMessage/fileMessage.ts app/views/RoomView/List/hooks/useUploadStatus.ts app/views/RoomView/List/hooks/usePendingUploads.ts app/containers/message/components/UploadStatus.tsx
```

| Code                                                                                                                                                                                                                                                                                                         | What the model covers                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `performUpload.ts` `performUpload`, `removeOnMessageArrival`                                                                                                                                                                                                                                                 | queue check and attempt start, record creation, every `isCancelled` return, discard of a cancelled attempt's record, upload, file id save, confirm, delete on message arrival guarded by `!isCancelled()`, the catch that settles or returns, `endUploadAttempt` |
| `utils.ts` `beginUploadAttempt`, `isAttemptCancelled`, `endUploadAttempt`, `cancelUpload`, `writeToCurrentUploadRecord`, `destroyUploadRecord`, `discardCancelledUploadRecord`, `settleUpload`, `settleInactiveUploads`, `saveUploadedFile`, `createUploadRecord`, `resetUploadRecord`, `insertUploadRecord` | as cited in the model                                                                                                                                                                                                                                            |
| `sendFileMessageV2.ts`                                                                                                                                                                                                                                                                                       | `rooms.media` answer and `rooms.mediaConfirm` posted, failed, or posted with a lost answer                                                                                                                                                                       |
| `fileMessage.ts` `waitForFileMessage`, `hasFileMessage`                                                                                                                                                                                                                                                      | resolves true once the message is stored, false with no file id or after the wait                                                                                                                                                                                |
| `useUploadStatus.ts`, `UploadStatus.tsx`                                                                                                                                                                                                                                                                     | Try again only on a failed record, Cancel/Remove on any shown record, Try again calls `sendFileMessage(..., isRetry = true)`                                                                                                                                     |
| `usePendingUploads.ts` `useSettleInactiveUploads`                                                                                                                                                                                                                                                            | opening the Room runs `settleInactiveUploads` once                                                                                                                                                                                                               |

Move the sync commit forward, here and in `metadata.sync`, only after you have read the covered code at the new commit and confirmed the model still describes it (or updated the model and rerun `check.sh` and `mutants.sh`). Then update the line numbers.

## Mutants

`mutants.sh` reruns the invariants once per mutant. Each must be caught:

- `endAnyAttempt`: `endUploadAttempt` drops the queue entry of a newer attempt (`utils.ts:39`) → `NoStuckProgress`.
- `noDiscardCancelled`: no discard of a cancelled attempt's new record (`performUpload.ts:111-114`) → `NoStuckProgress`.
- `destroyWithoutCancelCheck`: `removeOnMessageArrival` deletes even when cancelled (`performUpload.ts:63`) → `FailedUploadKeptUntilShownOrRemoved`.
- `settleIgnoresFileIdChange`: `settleUpload` ignores that the file id changed while it waited (`utils.ts:110`) → `FailedUploadKeptUntilShownOrRemoved`.
- `settleWithoutCanSettle`: `settleUpload` ignores `canSettle` (`utils.ts:110`) → `FailedRowHasNoRunningUpload`.
- `cancelKeepsQueue`: `cancelUpload` keeps the queue entry (`utils.ts:47`) → `FailedSendShowsTryAgainUnlessStartedWhileRemoving`.
- `retryIgnoresShownFile`: `createUploadRecord` skips the `hasFileMessage` check (`utils.ts:228`) → `RetryAloneNeverRepostsShownFile`.

`noCancelCheckInCatch` (drop `performUpload.ts:150`) is equivalent: `settleUpload` checks `canSettle` inside its write (`utils.ts:110`) and `performUpload.ts:164` returns when cancelled, so no Upload record changes. Only the wasted 5 s wait differs.

## Not covered

- `sendFileMessage` (servers below 6.10, `rooms.upload` posts with the upload): the model posts only on `rooms.mediaConfirm`.
- More than one Cancel/Remove (`MaxCancels = 1`; 2 gives 77,327 states and the same results), more than two attempts, more than one Room open, two files, two Rooms, threads (`tmid`).
- Switching workspace and coming back (`isReopenedUploadDatabase`, `getCurrentUploadRecord` re-finding the record by id): the model keeps one database, so the `!isCancelled()` guard at `performUpload.ts:63` holds there through `Live(g)` too; its mutant is caught only through `settleInactiveUploads`.
- Progress writes (`createProgressWriter`), the progress value, encryption (`Encryption.encryptFile`, the `e2e` confirm), the app being killed mid-upload.
- The media cache seed (`seedSentMediaCache.ts`, `stageMediaFile`/`placeStagedMediaFile`/`discardStagedMediaFile` in `handleMediaDownload.ts`) and the video thumbnail cache (`videoThumbnail.ts`): their effect on the record is only `cachedFileUri`, which no rule reads.
- How the list merges Temp upload messages with stored messages (`mergePendingMessages`, `uploadToTempMessage`), and the composer refusing attachments with `canUpload` false.
- A failed Temp upload message next to its own sent message, when the message arrives after the 5 s wait: the code accepts it, and Try again then removes the record without posting (`utils.ts:228-236`). No rule forbids it.
