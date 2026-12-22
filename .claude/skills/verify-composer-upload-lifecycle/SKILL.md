---
name: verify-composer-upload-lifecycle
description: Checks where a file sent from the Room composer or the in-app ShareView ends up. Model-checks every order of a second Send tap, the quote link being prepared, the upload record being found, saved or not saved, the upload failing or being accepted, Cancel and Try again; model-checks that a file that was never saved comes back with its caption and quote when you record audio, edit a message or open the reaction picker meanwhile; checks that recorded runs of the real MessageComposer, sendAttachments, sendFileMessageV2 and UploadProgress follow the model; and replays each known bug path on that real code over a real WatermelonDB. Use before merging a change to handleSendMessage in MessageComposer.tsx, useReturnUnsavedAttachments, useAutoSaveDraft, the draft load in ComposerInput, sendAttachments, createUploadRecord, UploadNotSavedError, sendFileMessageV2, the Upload model or uploads table, UploadProgress, or ShareView send, or when a file shows both in the composer and in the upload banner, a sent file disappears, Try again sends a file without its text or quote, or a returned file has lost its caption or quote.
metadata:
  covers:
    - app/containers/MessageComposer/MessageComposer.tsx
    - app/containers/MessageComposer/hooks/useReturnUnsavedAttachments.ts
    - app/containers/MessageComposer/hooks/useAutoSaveDraft.ts
    - app/containers/MessageComposer/components/Buttons/MicOrSendButton.tsx
    - app/containers/MessageComposer/components/ComposerInput.tsx
    - app/containers/MessageComposer/components/MessageComposerContent.tsx
    - app/containers/MessageComposer/components/RecordAudio/RecordAudio.tsx
    - app/containers/message/stores/MessageActionStore.tsx
    - app/views/RoomView/hooks/useMessageActions.tsx
    - app/views/RoomView/hooks/useReactionActions.ts
    - app/lib/methods/sendFileMessage/sendAttachments.ts
    - app/lib/methods/sendFileMessage/utils.ts
    - app/lib/methods/sendFileMessage/sendFileMessageV2.ts
    - app/lib/database/model/Upload.ts
    - app/lib/database/schema/app.ts
    - app/lib/database/services/Upload.ts
    - app/views/RoomView/components/UploadProgress.tsx
    - app/views/ShareView/index.tsx
  check: $SKILL_DIR/check-open-findings.sh
---

# Verify the composer upload lifecycle

The promise: a file you send, and the text and quote you typed with it, end in exactly one place. That place is the Room (sent), the upload banner (waiting for Try again), the composer (given back), or nowhere because you cancelled it.

One script runs three checks:

- **Model.** `model/ComposerUploadLifecycle.tla` is a TLA+ model of one file and up to three sends of it: `tap1`, `tap2` and `retry` (Try again). everystate checks each rule in every order of steps. `model/ReturnedFileText.tla` is a second model: a file whose upload is never saved, a second file sent the same way, and what the user does in the composer before they come back.
- **Recorded runs.** `harness/composerUploadLifecycle.verify.tsx` renders the real `MessageComposer` and `UploadProgress` over a real WatermelonDB (the LokiJS adapter) and drives each run step by step. `everystate conform` checks that each run is a behavior of its model (`TRACES` and `RETURN_TRACES` in `check.sh`).
- **Replays.** The same harness replays each bug path on the real code and asserts only what the user sees or the server receives. A replay does not care how a fix works.

## Rules

| Rule                        | Plain sentence                                                                                                                               | Harm when broken                                                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TypedTextNeverLost`        | The text and quote you sent with a file are in the composer, or saved with the upload so Try again sends them, or sent, or cancelled by you. | After a failed upload, Try again posts the photo without its caption and quote, and the text is gone. Or a photo that could not be saved comes back without its caption, because its return also ended an edit. |
| `ReturnedFileIsNowhereElse` | A file that comes back to the composer is not also uploading, waiting for Try again, sent or cancelled.                                      | The photo sits in the composer while it is being posted, so the user sends it twice.                                                                                                                            |
| `FileNeverLost`             | A file you tapped Send on is held by a send, or is in the composer, in the upload banner, sent, or cancelled by you.                         | A photo disappears without a message or an error.                                                                                                                                                               |

`ReturnedFileText.tla` has its own rules. They look only at the moment after the file came back and the user's other activity ended:

| Rule                                 | Plain sentence                                                                                                                                  | Harm when broken                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `RecordingKeepsCaptionAndQuote`      | A file that was never saved comes back while you record audio, and its caption and quote are in the composer once the recording ends.           | The photo comes back alone. The caption and the quote are gone.                                                                  |
| `EditKeepsCaptionAndQuote`           | A file that was never saved comes back while you edit a message, and its caption and quote are in the composer once you cancel the edit.        | The photo comes back alone. The caption and the quote are gone.                                                                  |
| `ReactionPickerKeepsCaptionAndQuote` | A file that was never saved comes back while the reaction picker is open, and its caption and quote are in the composer once the picker closes. | The photo comes back without its quote, so it is sent as a plain message.                                                        |
| `DraftLoadKeepsCaptionAndQuote`      | A file that was never saved comes back, and its caption and quote are still in the composer once the Draft Message has loaded.                  | You quote another message, record audio and delete the recording. The photo is there, but its caption and its quote are gone.    |
| `ReturnedCaptionsKeepEachOther`      | Two files that were never saved come back, and the captions of both are in the composer.                                                        | You send two photos, one after the other. Both come back with only the second caption, and the first photo is then sent with it. |

The first three look at runs where no Draft Message was put into the composer. `DraftLoadKeepsCaptionAndQuote` looks at the runs where one was, so together they cover every run. These four look at the caption of the file that came back last; `ReturnedCaptionsKeepEachOther` looks at both captions.

The checker also checks for deadlock.

`SentAtMostOnce` is the fourth rule: the same file is posted to the Room at most once. It holds because the file leaves the composer before the quote link is prepared, so a second tap has nothing to send.

One more rule is printed as `KNOWN` and never changes the exit code. It was broken before the composer started clearing itself at Send, on code this area shares:

- `CancelledFileIsNotSent`: `sendFileMessageV2` does not look at the record again after `Encryption.encryptFile` and `copyFileToCacheDirectoryIfNeeded`, so a file cancelled in that window is still posted.

Move a rule from `KNOWN_RULES` to `RULES` in `check.sh` when the code is fixed.

## When to run it

Run it when a diff touches a file in `metadata.covers`, adds another caller of `sendAttachments` or `createUploadRecord`, or changes what clears the composer at Send. Look functions up by name, because line numbers move.

## Run

From the repo root:

```sh
.claude/skills/verify-composer-upload-lifecycle/check.sh
```

It runs `everystate@0.4.6` through `pnpm dlx` and the harness through `pnpm jest`. It needs `node_modules` installed and GNU `timeout` (or `gtimeout`). It stops at 60 seconds and exits non-zero, because an unfinished check certifies nothing. `ComposerUploadLifecycle` has 218 distinct states and `ReturnedFileText` has 2344. The run takes about 6 seconds, and up to 52 with a cold cache.

## Open findings

### A Draft Message erases a returned caption and quote

`DraftLoadKeepsCaptionAndQuote` breaks in the model and in two replays. `ComposerInput` loads the draft each time it mounts, and `useReturnUnsavedAttachments` puts the caption and quote back before that load ends. The draft then replaces both. Path: 1. you send a file with a caption and a quote; 2. you quote another message; 3. you start recording audio, which saves a draft with only the other quote; 4. saving the upload fails; 5. you delete the recording, and the caption and quote come back; 6. the draft loads. An edit that is open when the recording ends delays the load until the edit ends, with the same result.

`metadata.check` fails while this is open. When it is fixed, set `ReturnWaitsForDraft` to TRUE in `ReturnedFileText.tla`, or change `DraftLoads` when the fix is another one.

### The second returned file replaces the caption of the first

`ReturnedCaptionsKeepEachOther` breaks in the model and in two replays. `useReturnUnsavedAttachments` calls `setInput` for each returned file, and `setInput` replaces the text. Path: 1. you send a file with a caption; 2. you send a second file with another caption; 3. saving the first upload fails and the file comes back with its caption; 4. saving the second fails, and its caption replaces the first. The next Send posts the first file with the second caption. A second file without a caption clears the first caption the same way.

`metadata.check` fails while this is open. When it is fixed, set `ReturnKeepsOtherCaptions` to TRUE in `ReturnedFileText.tla`, or change `PutBack` when the fix is another one. The draft finding can also break this rule, so it holds in the model only when both are fixed.

### A failed upload loses its caption and quote

`TypedTextNeverLost` still breaks for a file whose upload was saved and then failed: the uploads table has no `msg`, so Try again posts the file without its caption and quote. `check.sh` fails on it once in the model and in two replays (the Room composer and ShareView).

`metadata.check` runs `check-open-findings.sh`, which passes only while exactly those three lines fail. Never add a line to it for a finding that is waiting for its fix. When the finding is fixed, set `RecordKeepsText` or `FailedUploadReturnsText` in the model, point `metadata.check` back at `check.sh` and delete `check-open-findings.sh`.

## Reading a line

- `PASS` / `FAIL model of the current code`: the model only. It changes when you edit the model, not when you edit the app.
- `PASS` / `FAIL real code`: a replay on the real code. It turns green with the fix, before any model edit.
- `CONFORMS` / `FAIL conformance <run>`: whether the recorded run of the real code is a behavior of the model. The `.out` file names the first observation that no model step explains.
- `DRIFT`: a code line that the model mirrors (`ANCHORS` in `check.sh`) is gone. Read the change, mirror it in the model if it changes behavior, then update the anchor.
- `HOLDS fixed variant …`: the model with a fix, where every rule holds. It shows the rules can be met.
- `CAUGHT mutant …`: the fixed model with one part broken again. `MISSED` means a rule stopped guarding what it claims. `STALE` means a mutated text is gone from the model, so update the mutant.

Mutants, each on the fixed model:

- `text-not-saved` (`TypedTextNeverLost`): the upload record has no `msg`, as at the sync commit. Path: 1. you tap Send; 2. the send looks for a saved upload; 3. the upload is saved; 4. the upload fails. The text is nowhere, so Try again cannot send it.
- `file-cleared-after-quote` (`ReturnedFileIsNowhereElse`): `clearAttachments()` runs after `await prepareQuoteMessage`, as before the double tap was fixed. Path: 1. you tap Send with a quote; 2. you tap Send again; 3. both quote links are ready; 4. both sends find no saved upload; 5. the first send saves it; 6. the second save fails, because the record exists; 7. the file comes back to the composer while the first send uploads it.
- `second-create-ignored` (`TypedTextNeverLost`): the second save is treated as "already uploading" instead of closing the double tap. When the second tap saves first, the first tap is dropped with the text it carries. This is not a fix.
- `return-during-edit` (`TypedTextNeverLost`): the file comes back during the edit, and the input clears itself when the edit ends. Path: 1. you tap Send; 2. the send looks for a saved upload; 3. you start editing a message; 4. saving the upload fails; 5. the file comes back; 6. the edit ends and its text is gone.
- `saved-upload-also-returns` (`ReturnedFileIsNowhereElse`): a file already in the upload banner also comes back, as before `UploadNotSavedError` existed.
- `unsaved-file-dropped` (`FileNeverLost`): a file whose upload was not saved is not given back.
- `failed-upload-not-kept` (`FileNeverLost`): a failed upload leaves no record.

Mutants on the `ReturnedFileText` model, one per thing the file must wait for, and one for a second returned file:

- `return-during-recording` (`RecordingKeepsCaptionAndQuote`): the text goes to the input's ref, which is null while recording, so it throws before the quote returns.
- `return-during-message-edit` (`EditKeepsCaptionAndQuote`): `requestQuote` ignores the quote, and the end of the edit clears the caption.
- `return-before-draft-loads` (`DraftLoadKeepsCaptionAndQuote`): the text returns while the draft is still loading, as in the open finding.
- `second-return-replaces-caption` (`ReturnedCaptionsKeepEachOther`): the caption of the second returned file replaces the first, as in the open finding.
- `return-during-reaction` (`ReactionPickerKeepsCaptionAndQuote`): `requestQuote` ignores the quote.

## Updating the model for a fix

Five operators at the top of the model describe the code. Change the one that the fix changes, then run the check:

- `RecordKeepsText`: TRUE when the upload record saves `msg` and `asPlain()` returns it.
- `FailedUploadReturnsText`: TRUE when the composer gets the text and quote back after a failed upload that was saved.
- `ClearsFileBeforeQuoting`: TRUE when the file leaves the composer before `prepareQuoteMessage` is awaited. A guard that ignores a second Send while the first prepares its quote has the same effect in the model.
- `ReturnWaitsForEdit`: TRUE while `useReturnUnsavedAttachments` holds a returned file until the edit ends.
- `SecondCreateReturnsFile`: FALSE when a create that fails because the record exists no longer throws `UploadNotSavedError`.

At the top of `ReturnedFileText.tla`, `ReturnWaitsForRecording`, `ReturnWaitsForEdit` and `ReturnWaitsForReaction` mirror `isComposerBusy` in `useReturnUnsavedAttachments`. `ReturnWaitsForDraft` is TRUE when a returned file also waits for the draft load. The file, its caption and its quote are held together, in the order the files came back.

## Is it a bug or a modeling error?

Read every model result with `/statechart`, on a copy of `model/` in `.scratch/` or a `mktemp -d`. Then look at the real code lines in the same run. A rule that breaks in the model and in a replay is a bug in the app. A rule that breaks only in the model needs a new replay that takes the same steps: if the real code does not reproduce it, the model is wrong. A run that does not conform means that the code or the model changed: decide against the code which one is right.

## Scope and bounds

- One file, two Send taps, one Try again, one server account. The second tap comes after the first. The quote is on or off.
- The user's text and quote are one value in the model. The replays check them separately.
- An edit starts only while a send runs and the composer has no text of the user. The edit ends with a clear input.
- A step of the model is one database write or one wait in the code. The server accepting the file and the record being destroyed are one step.
- The harness replaces `Encryption.encryptFile`, `FileUpload`, `fetch`, `getPermalinkMessage` and the message lookup. LokiJS rejects a second record with the same id, as SQLite does (`"id" primary key` and a plain `insert`), and WatermelonDB adds a record to its cache only after the adapter accepts the batch.
- `ReturnedFileText.tla` has one Send of a file with a caption and maybe a quote, and one more Send of a second file with only a caption. Neither upload is saved. The second Send happens before the first file returns. The model gives the second file a caption; a replay covers one without. The user types nothing else, may quote one other message before the file returns, and removes no quote. The recording ends with a delete, and the edit with Cancel. Saving the edit ends it the same way as Cancel, and a replay checks that the saved edit does not take the returned file. Sending the recording is not modeled.
- The draft model relies on WatermelonDB: the Subscription is in `RecordCache`, so the draft loads before the next tap, and `Database.batch` keeps a failed write on the cached record, so a load never sees an older draft than the last one saved. The replay reads the real database; the recorded run holds the load back to observe the step before it.
- Not covered: leaving the Room while a send runs, a newer draft or the text of an active edit overwritten when a file comes back, files with `canUpload: false`, batches of several files, `sendFileMessage` for servers below 6.10, the share extension, encryption, and an app restart during an upload.

## Coverage record

Sync commit: `b47fa326bfa1bab64a6bd47d38ffb5b000e196b2`. Move it forward only after you confirm that the model and the harness describe the code at the new commit.

| Part of the check                                    | Code                                                                                                                                                                                  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TapSend`, `QuotePrepared`, `UnsavedFileReturns`     | `handleSendMessage` in `app/containers/MessageComposer/MessageComposer.tsx`; `useReturnUnsavedAttachments`; `sendAttachments`                                                         |
| `StartEdit`, `EndEdit`                               | `requestEditing` and `setQuoteMessageIds` in `app/containers/message/stores/MessageActionStore.tsx`; the edit effect in `app/containers/MessageComposer/components/ComposerInput.tsx` |
| `FindUploadRecord`, `CreateUploadRecord`             | `createUploadRecord` and `persistUploadError` in `app/lib/methods/sendFileMessage/utils.ts`                                                                                           |
| `UploadStarts`, `ServerAccepts`, `UploadFails`       | `sendFileMessageV2`, `isUploadCancelled` and `endUpload`                                                                                                                              |
| `CancelUpload`, `TapTryAgain`                        | `cancelUpload`; `deleteUpload`, `handleCancelUpload` and `tryAgain` in `app/views/RoomView/components/UploadProgress.tsx`                                                             |
| `RecordKeepsText`                                    | `app/lib/database/model/Upload.ts` and the `uploads` table in `app/lib/database/schema/app.ts`                                                                                        |
| `StartRecording`, `EndRecording`                     | `MicOrSendButton.tsx`, `MessageComposerContent.tsx` and `cancelRecording` in `RecordAudio.tsx`                                                                                        |
| `FileReturns`, `SecondFileReturns`, `PutBack`        | `useReturnUnsavedAttachments`; `requestQuote` in `MessageActionStore.tsx`                                                                                                             |
| `CancelEdit`, `StartReacting`, `CloseReactionPicker` | the edit effect in `ComposerInput.tsx`; `onReactionInit` and `onEditCancel` in `app/views/RoomView/hooks/useMessageActions.tsx`; `onReactionClose` in `useReactionActions.ts`         |
| `SavedDraft`, `SaveDraft`                            | `serializeDraft` and `saveDraft` in `app/containers/MessageComposer/hooks/useAutoSaveDraft.ts`                                                                                        |
| `DraftLoads`                                         | `setDraftMessage` in `app/containers/MessageComposer/components/ComposerInput.tsx`; `loadDraftMessage`                                                                                |
| `QuoteAnother`                                       | `requestQuote` in `MessageActionStore.tsx`                                                                                                                                            |
| `TapSendAgain`                                       | `handleSendMessage` in `MessageComposer.tsx`, after a second file is attached                                                                                                         |
| ShareView replay                                     | `send` and `returnComposerContents` in `app/views/ShareView/index.tsx`                                                                                                                |

After a change that did not run this check, use `/maintain-formal-verification-skill`.
