---
name: verify-video-thumbnail-cache
description: Model-checks the video thumbnail cache (loadVideoThumbnail, resolveThumbnail, runOnScreenFirst, extractThumbnail and resetVideoThumbnails in app/lib/methods/videoThumbnail.ts, useVideoThumbnail with isMessageOnScreen, getThumbnailSource in the message Video attachment, the download, cache and decryption paths of useMediaAutoDownload and handleMediaDownload, and the reset in clearCacheAndReconnect) in three TLA+ models checked with everystate, plus a Jest test that checks recorded runs of the real code against the models. Use before merging a change to those files, or when a video frame is extracted twice, extractions pile up or the extraction queue stalls, a video off screen is extracted before one on screen, a failed thumbnail retries or never recovers, a thumbnail hangs or shows blank after Clear cache, an extraction queued before Clear cache still runs, or a frame is extracted from a remote, encrypted or unsupported video.
metadata:
  covers:
    - app/lib/methods/videoThumbnail.ts
    - app/containers/message/hooks/useVideoThumbnail.ts
    - app/containers/message/components/Attachments/Video.tsx
    - app/containers/message/hooks/useMediaAutoDownload.tsx
    - app/lib/methods/handleMediaDownload.ts
    - app/lib/methods/clearCache.ts
    - app/lib/methods/messagesOnScreen.ts
    - app/views/RoomView/List/hooks/useMessagesOnScreen.ts
    - app/views/RoomView/List/components/List.tsx
  check: $SKILL_DIR/check.sh
---

# Verify the video thumbnail cache

Three hand-written TLA+ models in `model/`, one per component, because their leads do not interact:

| Model                    | What it describes                                                                                                                                                               | Variables                                                                                                                                                                                                                      | Distinct states |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| `VideoThumbnailRequests` | One video: two overlapping `loadVideoThumbnail` requests, their cache entry, the file versions they read, the thumbnail on disk, and Clear cache.                               | `videoKind`, `videoMtime`, `thumbnailOnDisk`, `cacheGeneration`, `entry`, `subscribersSeeReady`, `request`, `calls`; rule history: `extractions`, `oldGenerationExtracted`, `loadRejected`, `completeFileLeftWithoutThumbnail` | 24,182          |
| `VideoThumbnailQueue`    | The extraction queue (`runOnScreenFirst`, `startNextExtraction`, `findNextExtractionIndex`) with three tasks and the on-screen state each task's `isOnScreen` reads.            | `stage`, `promise`, `onScreen`, `waitingExtractions`, `isExtracting`; rule history: `startedOffScreenOverOnScreen`                                                                                                             | 624             |
| `VideoThumbnailSource`   | Which video a mounted message asks a thumbnail for: `getThumbnailSource` over the download, cache, decryption and Clear cache paths of `useMediaAutoDownload` and the database. | `status`, `listening`, `overrideLink`, `overrideDecrypted`, `propLocal`, `propEncrypted`, `dbLocal`, `dbEncrypted`, `playable`, `documentDirectory`, `fileOnDisk`, `downloading`; rule history: `requestedIneligible`          | 170             |

Each guard condition in a model carries a `\*` citation of the line it mirrors. Each model has a `.cfg` with every invariant of that model and a `.view.ts` that labels states and steps for `/statechart`.

## Leads

Places where the code depends on the order of events and no line rules the bad order out (line numbers at the sync commit):

- `app/lib/methods/videoThumbnail.ts:123`: a second `loadVideoThumbnail` for a video whose entry is `pending` returns at once and waits on the subscription instead of starting a second request.
- `app/lib/methods/videoThumbnail.ts:102`: a retry reads the video version after an `await` and compares it with the failure's version; a download or decryption can change the file in between.
- `app/lib/methods/videoThumbnail.ts:85` and `:92`: a failure records the version read inside the queue, so a download that finishes while the request waits in the queue does not get the complete file extracted twice.
- `app/lib/methods/videoThumbnail.ts:106-108`: the disk check returns the thumbnail path only when the file exists.
- `app/lib/methods/videoThumbnail.ts:111` and `:85-87`: the queue's task checks `isCurrentRequest()` before `extractThumbnail`, which then awaits the version read before calling `getThumbnailAsync`; Clear cache can land in that `await` (see Known findings).
- `app/lib/methods/videoThumbnail.ts:127-128`, `:136` and `app/lib/methods/clearCache.ts:45-46`: a request captures `cacheGeneration` when it starts and writes its entry only if Clear cache has not bumped it since.
- `app/lib/methods/videoThumbnail.ts:88`: `moveAsync` writes the thumbnail natively before the JS continuation runs; Clear cache can delete it in between.
- `app/lib/methods/videoThumbnail.ts:131-134`: a rejected version read or disk check settles as the previous failure, or a failure with no version.
- `app/lib/methods/videoThumbnail.ts:26-29` and `:129`: `setEntry` notifies subscribers; writing `pending` with `entries.set` does not.
- `app/lib/methods/videoThumbnail.ts:69` and `:57`: the queue starts a task only when none runs, and clears `isExtracting` only when the queue is empty.
- `app/lib/methods/videoThumbnail.ts:65`: each task settles its own promise (`.then(resolve, reject)`) and then starts the next one (`.finally(startNextExtraction)`).
- `app/lib/methods/videoThumbnail.ts:46-53`, `app/containers/message/hooks/useVideoThumbnail.ts:13` and `app/lib/methods/messagesOnScreen.ts:10-11`: the queue reads whether a message is on screen when it picks, through the closure the hook passes.
- `app/containers/message/components/Attachments/Video.tsx:30-36`: `getThumbnailSource` asks for a thumbnail only for a downloaded, decrypted, playable video under `LOCAL_DOCUMENT_DIRECTORY`.
- `app/containers/message/hooks/useMediaAutoDownload.tsx:145`, `:158-165`: a mount finds a cached file (a partial one counts), or resumes another mount's download, or downloads.
- `app/containers/message/hooks/useMediaAutoDownload.tsx:121-122` and `:151-153`: the mount that started a download marks the file decrypted; a mount that resumed it only gets the path from the emitter.
- `app/lib/methods/handleMediaDownload.ts:296-299`: `persistMessage` writes the local path and `e2e: 'done'` to the database before the emitter fires, so the rendered props lag the database.
- `app/lib/methods/handleMediaDownload.ts:132-139`: the local path starts with `LOCAL_DOCUMENT_DIRECTORY`, which `expo-file-system` types as `string | null`.

## Rules

| Rule                                            | Model    | Plain sentence                                                                                                                                                      | Harm when broken                                                                                                                    |
| ----------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `oneExtractionPerVideoVersion`                  | Requests | A request from the current cache generation extracts a frame at most once per version of the video file.                                                            | Scrolling a Room re-decodes the same video again and again.                                                                         |
| `oldGenerationNeverExtracts`                    | Requests | A request started before Clear cache never calls `getThumbnailAsync`.                                                                                               | After Clear cache, each extraction queued before it still decodes a video, and the thumbnails the Room asks for now wait behind it. |
| `loadNeverRejects`                              | Requests | The promise `loadVideoThumbnail` returns never rejects; a failure settles the entry as `failed`.                                                                    | Unhandled rejections from the hook's effect, which ignores the promise.                                                             |
| `subscribersNotifiedOnSettle`                   | Requests | Whenever a request settles the entry, subscribers are notified, so what `useSyncExternalStore` read matches the entry.                                              | A thumbnail that is ready but never appears until something else re-renders the message.                                            |
| `shownThumbnailIsOnDisk`                        | Requests | The entry is `ready` only while the thumbnail file is on disk, also after Clear cache deleted it.                                                                   | A blank frame where the video thumbnail should be.                                                                                  |
| `completedVideoGetsThumbnail`                   | Requests | A message that mounts with the complete video after its thumbnail failed on an older file gets a frame extracted from the complete file, unless its own read fails. | A video keeps the placeholder for the rest of the session though its file is complete.                                              |
| `pendingEntrySettles` (liveness, `--model` run) | Requests | Every `pending` entry settles eventually, unless Clear cache clears it first.                                                                                       | A video that never gets its thumbnail: every later mount sees `pending` and returns at once.                                        |
| `oneExtractionAtATime`                          | Queue    | At most one frame extraction runs at a time.                                                                                                                        | Several videos decode at once and the Room stutters or runs out of memory.                                                          |
| `queueNeverStalls`                              | Queue    | While a request waits in the queue, another extraction is running, so every waiting request is reached.                                                             | Thumbnails stop appearing for the rest of the session once the queue stops moving.                                                  |
| `extractsOnScreenFirst`                         | Queue    | When an extraction is taken from the queue while a waiting message is on screen, the one taken is on screen, judged at the moment of the pick.                      | The videos you are looking at keep their placeholders while frames are extracted for videos you scrolled past.                      |
| `failsOnlyOnOwnError`                           | Queue    | A request's promise rejects only when its own task rejected, never because an earlier one did.                                                                      | One broken video fails every later thumbnail.                                                                                       |
| `extractsOnlyEligibleVideos`                    | Source   | A message asks for a thumbnail only for a video file on disk that is decrypted, under the app's document directory and of a supported type.                         | Decoding a remote URL (network use) or an encrypted file.                                                                           |

`oneExtractionPerVideoVersion` counts only requests of the current cache generation; a request started before Clear cache is the subject of `oldGenerationNeverExtracts`. `extractsOnlyEligibleVideos` reads the message's view (`e2e`, `title_link`), not the bytes, and accepts a partial file: `checkCache` reports a partial file as cached, and the promise for that case is the retry in `completedVideoGetsThumbnail`. The checker also checks `NoDeadlock`; each model has a `Done` step for its finished states.

## Known findings

`oldGenerationNeverExtracts` breaks on the current code. Shortest path, from `/statechart`:

1. A message with the video mounts and `loadVideoThumbnail` starts a request.
2. The disk check answers: no thumbnail on disk. The request joins the queue, which is idle.
3. The queue starts the task: `isCurrentRequest()` is true, and `extractThumbnail` awaits `getVideoVersion`.
4. You tap Clear cache: `deleteMediaFiles` deletes the video and `resetVideoThumbnails` bumps `cacheGeneration`.
5. The version read answers and `extractThumbnail` calls `getThumbnailAsync` for the request started before Clear cache.

Replayed against the real code by `replays the known finding: a request started before Clear cache still calls getThumbnailAsync` in `__tests__/videoThumbnail.conform.test.ts`, which also checks the recorded run against the model with `oldGenerationNeverExtracts` as the only invariant (everystate exit 12). The harm in practice is small: the video was just deleted, so `getThumbnailAsync` fails at once and the result is dropped by the check at `:136`, but the queue waits for that native call. The fix would check `isCurrentRequest()` again after the version read. The code has had this window since the thumbnail cache landed (`ebd3a49038`); the earlier tla-ts model joined the generation check and the version read into one step, so it could not see it.

While this finding stands, `check.sh` reports it as `KNOWN` and the `no-generation-check-in-queue` mutant shows nothing. When the code is fixed, `KNOWN` turns into `FAIL`: move the rule into `REQUESTS_RULES` in `check.sh`, empty `REQUESTS_KNOWN_BROKEN`, delete the replay test, and update this section.

## When to run it

Run it when a diff touches a file in `metadata.covers`, adds another caller of `loadVideoThumbnail`, `resetVideoThumbnails` or `getThumbnailAsync`, or changes when `useMediaAutoDownload` sets `title_link` or `e2e`. Look functions up by name; line numbers move.

## Run

From the repo root:

```sh
.claude/skills/verify-video-thumbnail-cache/check.sh           # the gate: under 60 s
.claude/skills/verify-video-thumbnail-cache/check.sh --model   # counter-model, mutants and liveness
```

The gate (`metadata.check`):

1. Greps the covered files for the lines the models mirror (`ANCHORS`). `DRIFT` means one is gone: the code changed under the models.
2. Runs everystate (`pnpm dlx everystate@0.4.6 -workers auto`) once per model on every invariant that holds, and once on `oldGenerationNeverExtracts`, which must still break (Known findings).
3. Runs the conformance test (see Check the code against the model).
4. Stops at 60 s and exits non-zero (`TIMEOUT`), since an unfinished check certifies nothing.

It exits 0 exactly when it prints:

```
PASS  VideoThumbnailRequests: 24182 distinct states; holds: oneExtractionPerVideoVersion loadNeverRejects subscribersNotifiedOnSettle shownThumbnailIsOnDisk completedVideoGetsThumbnail
KNOWN VideoThumbnailRequests: oldGenerationNeverExtracts breaks on the current code (see Known findings in SKILL.md)
PASS  VideoThumbnailQueue: 624 distinct states; holds: oneExtractionAtATime queueNeverStalls extractsOnScreenFirst failsOnlyOnOwnError
PASS  VideoThumbnailSource: 170 distinct states; holds: extractsOnlyEligibleVideos
PASS  conformance: recorded runs of videoThumbnail.ts conform to the models
```

Measured at the sync commit: 10.1 s, 4.2 s and 9.9 s wall over three runs (load average about 140), most of it Jest start-up; the three everystate runs together find 24,976 distinct states.

`--model` shows each rule can fail. It runs the 2024 counter-model (`Code2024 = TRUE`: `getThumbnailAsync(url)` in every mount's effect, on whatever URL the attachment has, with no cache and no queue; `git show c34a1101cd -- app/containers/message/Components/Attachments/Video.tsx`), which must break `oneExtractionPerVideoVersion`, `oneExtractionAtATime` and `extractsOnlyEligibleVideos`; the liveness rule `pendingEntrySettles`, which must hold; and one mutant per guard, each of which puts one bug back into a model and must be `CAUGHT` by its rule:

- `no-shared-request`: drop `entry?.state === 'pending'` from the early return (`:123`), so a second mount starts a second request.
- `retries-unchanged-file`: drop the `isSameVideoVersion` check (`:102`) and always retry.
- `failure-recorded-without-version`: record `{ state: 'failed', videoVersion: null }` when the decode fails (`:92`).
- `version-read-after-failure`: read the version again after the decode failed and record that.
- `pre-queue-version-recorded`: read the version before the queue on every attempt and record that one on a decode failure.
- `outer-catch-records-null`: return `{ state: 'failed', videoVersion: null }` from the `.catch` (`:133`) instead of the previous entry.
- `size-only-comparison`: compare only `size` in `isSameVideoVersion` (`:82`); a failure on the encrypted bytes is then never retried after decryption.
- `failure-never-retried`: also return early for a `failed` entry (`:123`).
- `no-reset-call`: drop `resetVideoThumbnails()` from `clearCacheAndReconnect` (`clearCache.ts:46`).
- `no-generation-check`: drop `isCurrentRequest()` from `if (settled && isCurrentRequest())` (`:136`).
- `no-generation-check-in-queue`: drop `isCurrentRequest()` from the queue's task (`:111`). Shows nothing while the known finding stands (`KNOWN`).
- `no-exists-check`: return the thumbnail path without checking `cached.exists` (`:107`).
- `settle-without-notify`: write the settled entry with `entries.set` instead of `setEntry` (`:137`).
- `no-failure-handler-rejects` and `no-failure-handler-hangs`: drop the `.catch` (`:131`), so a rejected read rejects the promise and leaves the entry `pending`.
- `rejection-never-settles`: `.then(resolve)` without `reject` (`:65`), so a rejected version read in the queue never settles its entry.
- `no-serial-queue`: start the next extraction without the `!isExtracting` check (`:69`).
- `extracting-flag-never-reset`: never set `isExtracting` back to false (`:57`).
- `no-next-after-extraction`: drop `.finally(startNextExtraction)` (`:65`).
- `ignores-on-screen`: take the newest request without `findNextExtractionIndex` (`:48`).
- `hook-omits-on-screen`: `useVideoThumbnail` calls `loadVideoThumbnail(localVideoUri)` without the `isOnScreen` closure (`useVideoThumbnail.ts:13`).
- `on-screen-read-when-queued`: read `isOnScreen()` once when the request is queued instead of when it is picked.
- `shared-chain`: chain every task onto one shared promise, so a rejected task rejects every later one (`:65`).
- `source-ignores-*`: drop each clause of `getThumbnailSource` (`Video.tsx:32` the document directory, `:35` `status === 'downloaded'`, `!encrypted`, `isPlayable`).

Other outputs: `FAIL` means a rule's result changed; `MISSED` means a rule can no longer fail; `DEADLOCK` means a mutant deadlocked before its rule could fail; `STALE` means a mutated text is gone from the model, so update the mutant in `check.sh`; `error <dir>` means everystate did not finish, so read the files in that folder under `Tool output:`.

## Reading a result

Read every result with `/statechart`, on a copy of the model's `.tla`, `.cfg` and `.view.ts`. It gives each broken rule's shortest path as numbered steps in this model's words ("a message with the video mounts", "the disk check answers", "the queue starts the extraction", "you tap Clear cache"). `VideoThumbnailRequests` and `VideoThumbnailQueue` are over its chart budget, so it draws only bug paths for them; `VideoThumbnailSource` is drawn whole.

Then replay the path against the real code in a Jest test under `__tests__`: `__tests__/videoThumbnail.conform.test.ts` has the mocked `getInfoAsync`, `moveAsync` and `getThumbnailAsync` with one deferred promise per native call, and a step function per model action (`load`, `settleRead`, `finishExtraction`, `clearCache`, `downloadFinishes`, `request`, `scroll`, `extract`, `failVersionRead`, `failDecode`). For a `VideoThumbnailSource` path, render the `Video` attachment with `useMediaAutoDownload` mocked.

If the path replays, the bug is in the code: report it, and fix the code only when asked, then mirror the fix in the model. If a step cannot happen in the code, the model is wrong: fix it to match the code and rerun. Never weaken a rule to make it pass.

## Check the code against the model

`__tests__/videoThumbnail.conform.test.ts` drives the real `app/lib/methods/videoThumbnail.ts` through a happy path, a retry after a partial download, a failure, the known finding, and the queue's on-screen pick, records one JSON line per model step from inside the mocks (the action, its named parameters, and the variables the test can observe), and runs `everystate conform -trace` on each run against `VideoThumbnailRequests` or `VideoThumbnailQueue`. It also asserts that every native read the code made was answered as a model step, so an extra request cannot pass unrecorded. A run that does not conform names the first observation that no model step matches; decide against the code whether the recording, the model or the code is wrong. `VIDEO_THUMBNAIL_TRACE_DIR` keeps the traces; the gate puts them under `Tool output:`. The repo's `pnpm test` also runs this file, so it needs `pnpm dlx everystate@0.4.6` there too.

## Changing the verified code on purpose

When a diff changes covered code, mirror it in the model it belongs to (each operator is named after the code it mirrors: `LoadVideoThumbnail`, `ReturnsEarly`, `IsCurrentRequest`, `GetVideoVersion`, `IsSameVideoVersion`, `OuterCatch`, `RejectionCaught`, `QueueRejection`, `Settle`, `SetEntry`, `ResetVideoThumbnails`, `RunOnScreenFirst`, `StartNextExtraction`, `FindNextExtractionIndex`, `IsOnScreen`, `GetThumbnailSource`, `IsEncrypted`, `IsPlayable`, `TitleLinkInDocumentDirectory`), update its `\*` citations, the `ANCHORS` in `check.sh`, any mutant whose text moved, and the conformance test's step functions. `OwesCompleteFile`, `IsEligible` and the rule-history variables are the rules' bookkeeping, not mirrors; change them only when the product decision changes. Then rerun `check.sh` and `check.sh --model`, read every change with `/statechart`, and update the distinct states and timings above.

## Scope and assumptions

- Bounds. Requests: one video, two request slots (a request from before Clear cache and one after), three effect runs, three writes to the video file, one Clear cache. Queue: three tasks, each queued once. Source: one mounted message, with any number of remounts. A pass covers these bounds, not every number of videos or mounts.
- How the models join. Requests lets a queued request start at any later moment, in any order (a superset of the queue); Queue proves the queue starts every waiting request, one at a time, on-screen first. Requests lets a message mount with the video file in any state (a superset of what `getThumbnailSource` allows); Source proves which files a message asks for. An extraction only ever runs for a URI a message asked for.
- One step per JS task: a `.then` continuation runs with no other app event in between. A native call and the JS continuation that receives its result are separate steps where something can land between them (the version reads, the disk check, `moveAsync`).
- The disk check's native read and its continuation are one step; a Clear cache between them makes the request older than the cache, and `:136` drops its result.
- The version read inside the queue and the decoder opening the file are one step: a download that finishes in that native round trip leaves a failure recorded with the older version. The wait in the queue is not part of it.
- File versions: each write gets a new `modificationTime`; `encrypted` and `complete` have the same size, because AES-CTR keeps the length. Two different files with the same size and `modificationTime` at one path are not modeled.
- A download in flight may or may not have a partial file at the path (Android writes it as bytes arrive, iOS only when complete). Clear cache is the only deletion modeled. A file deleted by `decryptFile` on a checksum mismatch and an HTTP error body left at the path are not modeled.
- The database record of a mounted message starts in any combination of local or remote `title_link`, `e2e` pending or not, and file on disk or not.
- On screen: one message per task; several Room lists tracked at once, the viewability thresholds, and the order among on-screen requests are not checked.
- `isPlayable` is one boolean per attachment; the iOS and Android lists in `SUPPORTED_TYPES` are not enumerated.
- Not covered: React rendering beyond the subscription, two mounts of one message with different views at once, the contents of the extracted frame, and conformance of `VideoThumbnailSource` (its code is React hooks; the conformance test covers `videoThumbnail.ts` only).

## Coverage record

| Code (look up by name)                                                                                                                                                                                                                                                                  | Model                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/lib/methods/videoThumbnail.ts`: `loadVideoThumbnail`, `resolveThumbnail`, `extractThumbnail`, `getVideoVersion`, `isSameVideoVersion`, `setEntry`, `resetVideoThumbnails`, `getCachedVideoThumbnail`                                                                               | `VideoThumbnailRequests`: `LoadVideoThumbnail`, `VersionCheckSettles`, `DiskCheckSettles`, `TaskStarts`, `VersionReadSettles`, `ExtractionFinishes`, `SavedSettles`, `Settle`, `SetEntry`, `ResetVideoThumbnails` |
| `app/lib/methods/videoThumbnail.ts`: `runOnScreenFirst`, `startNextExtraction`, `findNextExtractionIndex`, `waitingExtractions`, `isExtracting`                                                                                                                                         | `VideoThumbnailQueue`: `RunOnScreenFirst`, `StartNextExtraction`, `FindNextExtractionIndex`, `TaskSettles`                                                                                                        |
| `app/containers/message/hooks/useVideoThumbnail.ts`: the effect and its `isOnScreen` closure, `useSyncExternalStore`                                                                                                                                                                    | `ThumbnailEffectRuns`, `IsOnScreen`, `subscribersSeeReady`                                                                                                                                                        |
| `app/lib/methods/messagesOnScreen.ts`: `isMessageOnScreen`, `trackMessagesOnScreen`; `app/views/RoomView/List/hooks/useMessagesOnScreen.ts`: `onViewableItemsChanged`; `app/views/RoomView/List/components/List.tsx`: the `viewabilityConfigCallbackPairs` it joins                     | `VideoThumbnailQueue`: `onScreen`, `MessageScrollsOnOrOffScreen`                                                                                                                                                  |
| `app/containers/message/components/Attachments/Video.tsx`: `getThumbnailSource`, `isPlayable`, `Thumbnail`, `_onPress`                                                                                                                                                                  | `VideoThumbnailSource`: `GetThumbnailSource`, `IsPlayable`, `TapStartsDownload`, `TapCancelsDownload`                                                                                                             |
| `app/containers/message/hooks/useMediaAutoDownload.tsx`: `useReducer` start state, `currentFile`, `isEncrypted`, `download`, `setDecrypted`, `updateCurrentFile`, `checkCache`, `downloadMediaListener`, `handleCache`                                                                  | `VideoThumbnailSource`: `MessageMounts`, `DownloadFinishes`, `DownloadFails`, `IsEncrypted`, `TitleLinkInDocumentDirectory`                                                                                       |
| `app/lib/methods/handleMediaDownload.ts`: `getFilePath`, `getMediaCache`, `downloadMediaFile` (with `addFileToDecryptFileQueue`, `persistMessage` and the emitter), `isDownloadActive`, `cancelDownload`, `deleteMediaFiles`; `app/lib/methods/clearCache.ts`: `clearCacheAndReconnect` | `VideoThumbnailRequests`: `DownloadStarts`, `DownloadFinishes`, `FileDecrypted`, `MediaCacheCleared`; `VideoThumbnailSource`: `DownloadFinishes`, `MessageRecordRenders`, `MediaCacheCleared`                     |

Sync commit: `86034952d6` (fix: connect iOS WebSocket to servers that require TLS 1.3). The covered code is unchanged from `ebd3a49038` (feat: show video thumbnails in message attachments) to it. Move it forward only after you confirm, by reading the covered code at the new commit, that the models still describe it and `check.sh` passes there.
