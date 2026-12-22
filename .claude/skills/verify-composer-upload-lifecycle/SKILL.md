---
name: verify-composer-upload-lifecycle
description: Checks where a file sent from the Room composer or the in-app ShareView ends up. Model-checks every order of a second Send tap, the quote link being prepared, the upload record being found, saved or not saved, the upload failing or being accepted, Cancel and Try again; checks that recorded runs of the real MessageComposer, sendAttachments, sendFileMessageV2 and UploadProgress follow the model; and replays each known bug path on that real code over a real WatermelonDB. Use before merging a change to handleSendMessage or restoreUnsavedAttachments in MessageComposer.tsx, sendAttachments, createUploadRecord, UploadNotSavedError, sendFileMessageV2, the Upload model or uploads table, UploadProgress, or ShareView send, or when a file shows both in the composer and in the upload banner, a sent file disappears, or Try again sends a file without its text or quote.
metadata:
  covers:
    - app/containers/MessageComposer/MessageComposer.tsx
    - app/containers/MessageComposer/components/ComposerInput.tsx
    - app/containers/message/stores/MessageActionStore.tsx
    - app/lib/methods/sendFileMessage/sendAttachments.ts
    - app/lib/methods/sendFileMessage/utils.ts
    - app/lib/methods/sendFileMessage/sendFileMessageV2.ts
    - app/lib/database/model/Upload.js
    - app/lib/database/schema/app.js
    - app/lib/database/services/Upload.ts
    - app/views/RoomView/components/UploadProgress.tsx
    - app/views/ShareView/index.tsx
  check: $SKILL_DIR/check-open-findings.sh
---

# Verify the composer upload lifecycle

The promise: a file you send, and the text and quote you typed with it, end in exactly one place. That place is the Room (sent), the upload banner (waiting for Try again), the composer (given back), or nowhere because you cancelled it.

One script runs three checks:

- **Model.** `model/ComposerUploadLifecycle.tla` is a TLA+ model of one file and up to three sends of it: `tap1`, `tap2` and `retry` (Try again). everystate checks each rule in every order of steps.
- **Recorded runs.** `harness/composerUploadLifecycle.verify.tsx` renders the real `MessageComposer` and `UploadProgress` over a real WatermelonDB (the LokiJS adapter) and drives six runs step by step. `everystate conform` checks that each run is a behavior of the model.
- **Replays.** The same harness replays each bug path on the real code and asserts only what the user sees or the server receives. A replay does not care how a fix works.

## Rules

| Rule                        | Plain sentence                                                                                                                               | Harm when broken                                                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TypedTextNeverLost`        | The text and quote you sent with a file are in the composer, or saved with the upload so Try again sends them, or sent, or cancelled by you. | After a failed upload, Try again posts the photo without its caption and quote, and the text is gone. Or a photo that could not be saved comes back without its caption, because its return also ended an edit. |
| `ReturnedFileIsNowhereElse` | A file that comes back to the composer is not also uploading, waiting for Try again, sent or cancelled.                                      | The photo sits in the composer while it is being posted, so the user sends it twice.                                                                                                                            |
| `FileNeverLost`             | A file you tapped Send on is held by a send, or is in the composer, in the upload banner, sent, or cancelled by you.                         | A photo disappears without a message or an error.                                                                                                                                                               |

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

It runs `everystate@0.4.6` through `pnpm dlx` and the harness through `pnpm jest`. It needs `node_modules` installed and GNU `timeout` (or `gtimeout`). It stops at 60 seconds and exits non-zero, because an unfinished check certifies nothing. The model has 222 distinct states.

## Open finding

`TypedTextNeverLost` still breaks for a file whose upload was saved and then failed: the uploads table has no `msg`, so Try again posts the file without its caption and quote. `check.sh` fails on it once in the model and in two replays (the Room composer and ShareView).

`metadata.check` runs `check-open-findings.sh`, which passes only while exactly those three lines fail. When the finding is fixed, set `RecordKeepsText` or `FailedUploadReturnsText` in the model, point `metadata.check` back at `check.sh` and delete `check-open-findings.sh`.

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
- `returned-file-ends-edit` (`TypedTextNeverLost`): `restoreUnsavedAttachments` called `setQuoteMessageIds`, which ends an active edit, and the input clears itself when an edit ends, as before `requestQuote` replaced it. Path: 1. you tap Send; 2. the send looks for a saved upload; 3. you start editing a message; 4. saving the upload fails; 5. the file comes back without its text.
- `saved-upload-also-returns` (`ReturnedFileIsNowhereElse`): a file already in the upload banner also comes back, as before `UploadNotSavedError` existed.
- `unsaved-file-dropped` (`FileNeverLost`): a file whose upload was not saved is not given back.
- `failed-upload-not-kept` (`FileNeverLost`): a failed upload leaves no record.

## Updating the model for a fix

Five operators at the top of the model describe the code. Change the one that the fix changes, then run the check:

- `RecordKeepsText`: TRUE when the upload record saves `msg` and `asPlain()` returns it.
- `FailedUploadReturnsText`: TRUE when the composer gets the text and quote back after a failed upload that was saved.
- `ClearsFileBeforeQuoting`: TRUE when the file leaves the composer before `prepareQuoteMessage` is awaited. A guard that ignores a second Send while the first prepares its quote has the same effect in the model.
- `ReturnedFileEndsEdit`: FALSE when a file that comes back leaves an active edit alone, or its text survives the end of the edit.
- `SecondCreateReturnsFile`: FALSE when a create that fails because the record exists no longer throws `UploadNotSavedError`.

## Is it a bug or a modeling error?

Read every model result with `/statechart`, on a copy of `model/` in `.scratch/` or a `mktemp -d`. Then look at the real code lines in the same run. A rule that breaks in the model and in a replay is a bug in the app. A rule that breaks only in the model needs a new replay that takes the same steps: if the real code does not reproduce it, the model is wrong. A run that does not conform means that the code or the model changed: decide against the code which one is right.

## Scope and bounds

- One file, two Send taps, one Try again, one server account. The second tap comes after the first. The quote is on or off.
- The user's text and quote are one value in the model. The replays check them separately.
- An edit starts only while a send runs and the composer has no text of the user. The edit is never finished in the model.
- A step of the model is one database write or one wait in the code. The server accepting the file and the record being destroyed are one step.
- The harness replaces `Encryption.encryptFile`, `FileUpload`, `fetch`, `getPermalinkMessage` and the message lookup. LokiJS rejects a second record with the same id, as SQLite does (`"id" primary key` and a plain `insert`), and WatermelonDB adds a record to its cache only after the adapter accepts the batch.
- Not covered: leaving the Room while a send runs, a newer draft or the text of an active edit overwritten when a file comes back, files with `canUpload: false`, batches of several files, `sendFileMessage` for servers below 6.10, the share extension, encryption, and an app restart during an upload.

## Coverage record

Sync commit: `0b128315a8659b1e83d9d4be673eb7d0d877d908`. Move it forward only after you confirm that the model and the harness describe the code at the new commit.

| Part of the check                                | Code                                                                                                                                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TapSend`, `QuotePrepared`, `UnsavedFileReturns` | `handleSendMessage` and `restoreUnsavedAttachments` in `app/containers/MessageComposer/MessageComposer.tsx`; `sendAttachments`                                                        |
| `StartEdit`                                      | `requestEditing` and `setQuoteMessageIds` in `app/containers/message/stores/MessageActionStore.tsx`; the edit effect in `app/containers/MessageComposer/components/ComposerInput.tsx` |
| `FindUploadRecord`, `CreateUploadRecord`         | `createUploadRecord` and `persistUploadError` in `app/lib/methods/sendFileMessage/utils.ts`                                                                                           |
| `UploadStarts`, `ServerAccepts`, `UploadFails`   | `sendFileMessageV2`, `isUploadCancelled` and `endUpload`                                                                                                                              |
| `CancelUpload`, `TapTryAgain`                    | `cancelUpload`; `deleteUpload`, `handleCancelUpload` and `tryAgain` in `app/views/RoomView/components/UploadProgress.tsx`                                                             |
| `RecordKeepsText`                                | `app/lib/database/model/Upload.js` and the `uploads` table in `app/lib/database/schema/app.js`                                                                                        |
| ShareView replay                                 | `send` and `returnComposerContents` in `app/views/ShareView/index.tsx`                                                                                                                |

After a change that did not run this check, use `/maintain-formal-verification-skill`.
