---
name: verify-video-thumbnail-cache
description: Model-checks the video thumbnail cache (loadVideoThumbnail, resolveThumbnail, runOnScreenFirst and resetVideoThumbnails in app/lib/methods/videoThumbnail.ts, useVideoThumbnail with isMessageOnScreen, getThumbnailSource in the message Video attachment, and the reset in clearCacheAndReconnect) over every order of message mounts and video path changes, messages scrolling on and off screen, downloads that finish or are cancelled, cache hits on the video file, Clear cache, decryption, size reads, disk checks and frame extractions that settle or fail. Use before merging a change to those files or to the media download cache, or when a video frame is extracted twice, extractions pile up or the extraction queue stalls, a video off screen is extracted before one on screen, a failed thumbnail retries or never recovers, a thumbnail hangs or shows blank after Clear cache, an extraction queued before Clear cache still runs, or a frame is extracted from a remote, encrypted or unsupported video.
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
  check-model: $SKILL_DIR/check.sh --model
  check-liveness: $SKILL_DIR/liveness.sh
---

# Verify the video thumbnail cache

One tla-ts model, `model/videoThumbnail.ts`, checked by TLC over every order of its events. It holds two video URIs (`v1`, `v2`). Each starts in every combination of download status (`notDownloaded`, `loading`, `downloaded`), still encrypted or not (`currentFile.e2e === 'pending'`), `title_link` under `LOCAL_DOCUMENT_DIRECTORY` or not, `video_type` (`video/mp4`, an unsupported `video/webm`, or none), the video file on disk (`absent`, `partial`, `encrypted` for complete bytes still waiting for decryption, `complete`), a download in flight or not, and the `<video>.thumbnail.jpg` file on disk or not, limited by `consistentStart` (a download in flight has a partial file, a downloaded status has a complete file, `encrypted` while the message is still encrypted, and an `encrypted` file belongs to a message that is still encrypted; a thumbnail file has a complete video next to it). `status` is the view of the message that is mounted now; the disk and the download are shared by every mount.

A video file gets a new version each time its content changes: a download starts, a download finishes, decryption rewrites it in place, or Clear cache deletes it. `frameTriedOnCurrentFile` and `currentRequestExtractedCurrentFile` record whether a frame was extracted from the current version, by any request and by a request from the current `cacheGeneration`. The version that `getVideoVersion` reads (`{ size, modificationTime }`) is `null` (no file), `partial`, `encrypted` or `complete`; one partial version stands for every partial one. `encrypted` and `complete` have the same size, because AES-CTR decryption keeps the length; only `modificationTime` tells them apart.

Each video has two request slots (`v1x`, `v1y`; `v2x`, `v2y`), because at most two requests for one video are in flight: one started before Clear cache and one after. A request remembers its `cacheGeneration`, the failed entry's `videoVersion` it started from (`previousFailure`), the version its read before the queue returned (`requestVideoVersion`, only on a retry) and the version its read inside the queue returned (`extractionVideoVersion`), and moves through the stages of `resolveThumbnail`: `versionCheck` (only on a retry), `diskCheck`, `queued` (in `waitingExtractions`), `started` (taken from the queue, its task about to run), `extracting`. The events are:

- `thumbnailEffectRuns`: a message with the video mounts, or its local video path changes, and the `useVideoThumbnail` effect runs (its dependencies are `localVideoUri` and `messageId`, and a mounted message keeps its id, so a re-render with the same path does not run it). It calls `loadVideoThumbnail` only when the model's mirror of `getThumbnailSource` returns a source. At most `MAX_EFFECTS = 3` runs in total, spread over both videos in every way. The event can happen at any moment, because a mount can: scrolling a Room away from a message and back remounts its row. Telling a mount apart from a path change would remove no order the code can take, so the model does not.
- `downloadStarts` (the Android legacy `downloadResumableTask` in expo-file-system writes into the target path as bytes arrive, so the file is `partial` from the start), `downloadCancelled` (`networkTaskCancelAsync` cancels the call and leaves the partial file), `downloadFinishes` (which also moves `title_link` into the document directory, as `useMediaAutoDownload` does with `setFileOverrides`), and `fileDecrypted` (`decryptFile` through `Encryption.addFileToDecryptFileQueue` rewrites the file in place: an `encrypted` file becomes `complete`, a new version at the same size).
- `otherCopyMountsDuringDecryption`: another copy of the message whose record is already decrypted mounts on the same local path while the file there is still `encrypted`. The reviewer's path: a thread reply loses its local `title_link` in `updateMessages`, downloads the encrypted file again to the same path, and the channel copy mounts while it waits for decryption. The mounted view is then downloaded, decrypted and local, so `getThumbnailSource` passes and a request decodes the encrypted bytes.
- `messageScrollsOnOrOffScreen`: the message with the video scrolls on or off screen (`messageOnScreen`). In the app, the Room list's viewability callback (`useMessagesOnScreen`) refills a set of on-screen message ids, and the `isOnScreen` closure each request hands to the queue (`() => isMessageOnScreen(messageId)` from `useVideoThumbnail`) reads it when `startNextExtraction` picks. The model keeps one message per video, so a request's `isOnScreen` is its video's `messageOnScreen`. The event flips it at any moment while a request waits in `waitingExtractions`: the queue reads it only then, and allowing it at other times would only hide deadlocks from `NoDeadlock`.
- `messageRemountsOnCachedFile`: a message with the video mounts again and `checkCache` in `useMediaAutoDownload` finds the video path on disk (`getMediaCache` is `getInfoAsync`, which says `exists` for a partial file): status `downloaded`, `title_link` local. `checkCache` runs before `isDownloadActive`.
- `mediaCacheCleared`: Clear cache in Settings (`clearCacheAndReconnect`): `deleteMediaFiles` deletes the server's media folder, thumbnails included, then `resetVideoThumbnails` bumps `cacheGeneration` and clears `entries`, and the database reset brings messages back with a remote `title_link`. The queue and the in-flight requests survive, because the JS bundle does not reload. At most once.
- `versionCheckSettles`: on a retry, the `getVideoVersion` at the start of `resolveThumbnail` answers, or rejects. The same version as the failure (`isSameVideoVersion`, size and `modificationTime`) returns the previous failure entry without extracting. A rejection reaches the `.catch` in `loadVideoThumbnail`, which returns the previous entry (`{ state: 'failed', videoVersion: null }` when there was none). A first attempt goes straight to the disk check.
- `diskCheckSettles`: `FileSystem.getInfoAsync(<video>.thumbnail.jpg)` answers from the disk (exists or missing), or rejects. On missing, `runOnScreenFirst` pushes the request onto `waitingExtractions` and, when `isExtracting` is false, `startNextExtraction` takes it at once and sets `isExtracting`.
- `extractionStarts`: the task of the request `startNextExtraction` took runs (`Promise.resolve().then(task)`). The queue is on-screen-first: `findNextExtractionIndex` picks the most recently queued request whose `isOnScreen()` is true when it picks, or the most recently queued one when none is, and `startNextExtraction` splices it out. When an extraction settles, its `.finally(startNextExtraction)` takes the next one this way, in the same step as the settle, or sets `isExtracting` back to false when none waits. A request from an older `cacheGeneration` fails `isCurrentRequest()` there and resolves `null` without reading the version or extracting. Otherwise the task, `extractThumbnail`, reads the version and starts `getThumbnailAsync` on the file as it is now; a rejected read rejects the run through `reject`, which the outer `.catch` turns into a failure, and the `.finally` still starts the next one. The version read and the decoder opening the file are one step (see Scope and assumptions).
- `extractionSettles`: `getThumbnailAsync` + `moveAsync` save the frame (only while the video file exists; it writes the thumbnail file), or one of them rejects and the failed entry records the version read inside the queue. A decode of `encrypted` bytes never saves a frame.

Every request settles through `settleRequest`, the mirror of the `.catch(...).then(...)` in `loadVideoThumbnail`, with the outcome `ready` or `failed` (a `TSettledEntry`), `skipped` (the `null` from a request skipped in the queue) or `rejected` (only in mutants that drop the `.catch`). It writes the entry only for `ready` or `failed` from a request of the current `cacheGeneration` (`settled && isCurrentRequest()`). `loadVideoThumbnail` returns `Promise<void>`: a caller that finds the entry `ready` or `pending` resolves at once, and the UI reads only through `getCachedVideoThumbnail` and the subscription. The version reads, the disk check, the queue start and the extraction settle are `@fair`: they happen eventually unless something stops them.

`CODE_2024 = 1` switches the effect to the 2024 `Thumbnail` (`git show c34a1101cd -- app/containers/message/Components/Attachments/Video.tsx`): `getThumbnailAsync(url)` in every mount's effect, on whatever URL the attachment has, with no cache and no queue.

## Rules

| Rule                                            | Plain sentence                                                                                                                                                                                                                                                | Harm when broken                                                                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `oneExtractionPerVideoVersion`                  | A request from the current cache generation extracts a frame (`getThumbnailAsync`) at most once per version of a video file. With no file change and no Clear cache, a video is extracted at most once, and a failure is retried only after the file changed. | Scrolling a Room re-decodes the same video again and again.                                                                         |
| `oldGenerationNeverExtracts`                    | A request from an older cache generation (started before Clear cache) never starts a frame extraction: it is skipped when its turn in the queue comes.                                                                                                        | After Clear cache, each extraction queued before it still decodes a video, and the thumbnails the Room asks for now wait behind it. |
| `oneExtractionAtATime`                          | At most one frame extraction runs at a time.                                                                                                                                                                                                                  | Several videos decode at once and the Room stutters or runs out of memory.                                                          |
| `queueNeverStalls`                              | While a request waits in `waitingExtractions`, another extraction is starting or running, so every waiting request is reached.                                                                                                                                | Thumbnails stop appearing for the rest of the session once the queue stops moving.                                                  |
| `failsOnlyOnOwnError`                           | A video's thumbnail fails only because its own version read, disk check, extraction or move failed, never because an earlier one did.                                                                                                                         | One broken video fails every later thumbnail.                                                                                       |
| `loadNeverRejects`                              | The promise `loadVideoThumbnail` returns never rejects; a failure settles the entry as `failed`.                                                                                                                                                              | Unhandled rejections from the hook's effect, which ignores the promise.                                                             |
| `subscribersNotifiedOnSettle`                   | Whenever a request settles the entry (`setEntry`), subscribers are notified, so what `useSyncExternalStore` read through `getCachedVideoThumbnail` matches the entry.                                                                                         | A thumbnail that is ready but never appears until something else re-renders the message.                                            |
| `pendingEntrySettles` (`@leadsTo entrySettled`) | Every `pending` entry settles eventually, unless Clear cache clears it first.                                                                                                                                                                                 | A video that never gets its thumbnail: every later mount sees `pending` and returns at once.                                        |
| `extractsOnlyEligibleVideos`                    | A frame is extracted only from a video file on disk that is decrypted, in the app's document directory and of a supported type.                                                                                                                               | Decoding a remote URL (network use) or an encrypted file.                                                                           |
| `shownThumbnailIsOnDisk`                        | A mounted message shows a video thumbnail only when the thumbnail file is on disk, also after Clear cache deleted it.                                                                                                                                         | A blank frame where the video thumbnail should be.                                                                                  |
| `completedVideoGetsThumbnail`                   | When a message mounts with the complete video file after its thumbnail failed on an older file (such as a partial download), that request extracts from the complete file or finds its thumbnail on disk, unless its own read fails.                          | A video keeps the placeholder for the rest of the session though its file is complete.                                              |
| `extractsOnScreenFirst`                         | When an extraction is taken from the queue while some waiting request's message is on screen, the one taken is on screen. It reads the on-screen state at the moment of the pick, not when the request was queued.                                            | The videos you are looking at keep their placeholders while frames are extracted for videos you scrolled past.                      |

`oneExtractionPerVideoVersion` counts only requests from the current cache generation. A request started before Clear cache is covered by `oldGenerationNeverExtracts`: it can still wait in the version read, the disk check or the queue while the video downloads again, and it skips its extraction when the queue reaches it. One that was already extracting when the cache was cleared decodes the old file, and its result is dropped.

`extractsOnlyEligibleVideos` reads the mounted message's view, not the bytes: a request from `otherCopyMountsDuringDecryption` decodes `encrypted` bytes without breaking it, and the promise for that path is that the failure is retried after decryption (`completedVideoGetsThumbnail`). It also accepts a partial file: `checkCache` reports a partial file as downloaded, and the fix for that case is to retry once the file is complete (`completedVideoGetsThumbnail`), not to stop the extraction.

TLC also checks `NoDeadlock`: every state where nothing can happen has finished all its work (`nothingInFlight`). `queueNeverStalls` names the stalled-queue case as a rule, because a stalled queue ends in a deadlock, which TLC reports before `pendingEntrySettles` could fail.

## When to run it

Run it when a diff touches a file in `metadata.covers`, adds another caller of `loadVideoThumbnail`, `resetVideoThumbnails` or `getThumbnailAsync`, or changes when `useMediaAutoDownload` sets `title_link` or `isEncrypted`. Look functions up by name; line numbers move.

## Run

From the repo root:

```sh
.claude/skills/verify-video-thumbnail-cache/check.sh             # gate: drift anchors + every invariant on the current code, about 15 s
.claude/skills/verify-video-thumbnail-cache/check.sh --model     # also the 2024 counter-model and the invariant mutants, about 35 s
.claude/skills/verify-video-thumbnail-cache/liveness.sh          # pendingEntrySettles and its two mutants, about 35 s
```

Times are on a 14-core Mac under heavy load from other work; each mode must finish within 60 s. `JOBS=<n>` caps the TLC processes run at once (default: every core).

The script:

1. Greps the covered files for the lines the model mirrors (the `ANCHORS` list), and checks that `resetVideoThumbnails()` is the line right after `await deleteMediaFiles(server);`. `DRIFT` means one is gone: the code changed under the model.
2. Splits the worlds into shards by the two videos' `video_type`, writes one copy of the model per shard into a fresh `mktemp -d` (printed as `Tool output:`), and runs `pnpm dlx tla-ts@0.0.10 videoThumbnail.ts` on every shard at once, with the cores split between them. `videoType` never changes, so no world of one shard reaches a world of another. The shards are (`video/mp4`, none), (`video/mp4`, `video/webm`), (none, `video/webm`) and (`video/webm`, `video/webm`): the model treats `v1` and `v2` alike, so a swapped pair repeats one already checked, and `video/mp4` and a missing type take the same path through every function (they differ only in which clause of `isPlayable` accepts them), so the (`video/mp4`, none) shard covers both clauses and also stands for (`video/mp4`, `video/mp4`) and (none, none).
3. The gate exports the eleven invariants together, one TLC run per shard. `--model` also runs the 2024 counter-model against the three rules it must break (the other rules describe a cache the 2024 code does not have), and one mutant per invariant guard, each with its rule alone exported on the (`video/mp4`, none) shard (`source-ignores-type` on (`video/mp4`, `video/webm`), since it needs an unsupported type). Each mutant puts back one bug in the model's mirror of the code and must be `CAUGHT` by its rule. `liveness.sh` (`check.sh --liveness`) checks `pendingEntrySettles` alone on every shard and its two mutants, with `MAX_EFFECTS = 2` (see Scope and assumptions).

The gate exits 0 exactly when the drift check is silent and the output is:

```
PASS  current code: every invariant holds (362750 distinct states in 4 shards)
```

`--model` adds, and exits 0 exactly when every line reads:

```
CAUGHT  2024 Video.tsx (getThumbnailAsync on every mount, no cache): oneExtractionPerVideoVersion
CAUGHT  2024 Video.tsx (getThumbnailAsync on every mount, no cache): oneExtractionAtATime
CAUGHT  2024 Video.tsx (getThumbnailAsync on every mount, no cache): extractsOnlyEligibleVideos
CAUGHT  mutant no-shared-request: oneExtractionPerVideoVersion
CAUGHT  mutant retries-unchanged-file: oneExtractionPerVideoVersion
CAUGHT  mutant failure-recorded-without-version: oneExtractionPerVideoVersion
CAUGHT  mutant version-read-after-failure: completedVideoGetsThumbnail
CAUGHT  mutant pre-queue-version-recorded: oneExtractionPerVideoVersion
CAUGHT  mutant outer-catch-records-null: oneExtractionPerVideoVersion
CAUGHT  mutant size-only-comparison: completedVideoGetsThumbnail
CAUGHT  mutant failure-never-retried: completedVideoGetsThumbnail
CAUGHT  mutant no-reset-call: shownThumbnailIsOnDisk
CAUGHT  mutant no-generation-check: completedVideoGetsThumbnail
CAUGHT  mutant no-generation-check-in-queue: oldGenerationNeverExtracts
CAUGHT  mutant no-serial-queue: oneExtractionAtATime
CAUGHT  mutant ignores-on-screen: extractsOnScreenFirst
CAUGHT  mutant hook-omits-on-screen: extractsOnScreenFirst
CAUGHT  mutant on-screen-read-when-queued: extractsOnScreenFirst
CAUGHT  mutant no-next-after-extraction: queueNeverStalls
CAUGHT  mutant extracting-flag-never-reset: queueNeverStalls
CAUGHT  mutant no-failure-handler-rejects: loadNeverRejects
CAUGHT  mutant settle-without-notify: subscribersNotifiedOnSettle
CAUGHT  mutant source-ignores-download-status: extractsOnlyEligibleVideos
CAUGHT  mutant source-ignores-encryption: extractsOnlyEligibleVideos
CAUGHT  mutant source-ignores-document-directory: extractsOnlyEligibleVideos
CAUGHT  mutant source-ignores-type: extractsOnlyEligibleVideos
CAUGHT  mutant no-exists-check: shownThumbnailIsOnDisk
```

`liveness.sh` exits 0 exactly when the output is:

```
PASS  current code: pendingEntrySettles holds (87741 distinct states in 4 shards)
CAUGHT  mutant rejection-never-settles: pendingEntrySettles
CAUGHT  mutant no-failure-handler-hangs: pendingEntrySettles
```

There are no open bugs: the current code must pass every rule. When `current code` breaks one, replay its path (see Reading a result) before changing the model or the rule.

`FAIL` names the rule the current code breaks and the shard where TLC found it. `MISSED` means a rule can no longer fail. `DEADLOCK` means a mutant stopped in a deadlock before its rule could fail, so it shows nothing about that rule. `STALE` means a mutated text is gone from the model: update the mutant in `check.sh`. `ERROR` means the model did not compile or TLC stopped; read the `tlc.out` it names.

The mutants, as code changes:

- `no-shared-request`: drop `entry?.state === 'pending'` from the early return in `loadVideoThumbnail`, so a call that finds a request in flight for the same video starts a second one instead of waiting for the first through the subscription.
- `retries-unchanged-file`: drop the `isSameVideoVersion` check in `resolveThumbnail` and always retry.
- `failure-recorded-without-version`: record `{ state: 'failed', videoVersion: null }` when the decode fails, instead of the version read inside the queue.
- `version-read-after-failure`: read the version again after the decode failed and record that.
- `pre-queue-version-recorded`: read the version before the queue on every attempt and record that one on a decode failure, as the code did before the read moved into `extractThumbnail`. A download that finishes while the request waits in the queue then gets the complete file extracted twice.
- `outer-catch-records-null`: return `{ state: 'failed', videoVersion: null }` from the `.catch` of `loadVideoThumbnail` instead of the previous entry.
- `size-only-comparison`: compare only `size` in `isSameVideoVersion`. A failure on the encrypted bytes is then never retried after decryption.
- `failure-never-retried`: make the early return in `loadVideoThumbnail` also return `Promise.resolve()` for a `failed` entry, so a failure is never retried, as before the partial-download fix (in the model the return sits after `previousFailure` is read, because TypeScript narrows `entries[v]` past an earlier return).
- `no-reset-call`: drop `resetVideoThumbnails()` from `clearCacheAndReconnect`.
- `no-generation-check`: drop `isCurrentRequest()` from `if (settled && isCurrentRequest())` in `loadVideoThumbnail`, so a request started before Clear cache writes its entry.
- `no-generation-check-in-queue`: call `extractThumbnail` in the `runOnScreenFirst` task without the `isCurrentRequest()` check, so a request started before Clear cache still extracts when the queue reaches it.
- `no-serial-queue`: call `startNextExtraction()` in `runOnScreenFirst` without the `!isExtracting` check, so every queued request starts at once.
- `ignores-on-screen`: `startNextExtraction` pops the most recently queued request without `findNextExtractionIndex`, as the newest-first queue did.
- `hook-omits-on-screen`: `useVideoThumbnail` calls `loadVideoThumbnail(localVideoUri)` without the `isOnScreen` closure, so every request gets the default `isNotOnScreen`.
- `on-screen-read-when-queued`: read `isOnScreen()` once when `runOnScreenFirst` queues the request and keep that value, instead of reading it when `startNextExtraction` picks.
- `no-next-after-extraction`: drop `.finally(startNextExtraction)`, so the queue stops after its first extraction.
- `extracting-flag-never-reset`: never set `isExtracting` back to false (`isExtracting = isExtracting || !!next`), so a request queued after the queue emptied never starts.
- `rejection-never-settles`: `.then(resolve)` without `reject`, so a version read that rejects inside the queue leaves that request's promise, and its entry, `pending` forever (the `.finally` still starts the next one).
- `no-failure-handler-rejects` and `no-failure-handler-hangs`: drop the `.catch` before `.then` in `loadVideoThumbnail`, so a rejected version read or disk check rejects the promise and skips the `.then`, leaving the entry `pending` (checked for both the rejection and the entry that never settles).
- `settle-without-notify`: write the settled entry with `entries.set` instead of `setEntry`, so subscribers are not notified.
- `source-ignores-*`: drop each clause of `getThumbnailSource` (`status === 'downloaded'`, `!encrypted`, `startsWith(LOCAL_DOCUMENT_DIRECTORY)`, `isPlayable`).
- `no-exists-check`: return the thumbnail path in `resolveThumbnail` without checking `cached.exists`.

`failsOnlyOnOwnError` has no mutant: each `runOnScreenFirst` task settles through its own `resolve` and `reject`, so the code has no shared chain left that could carry one request's failure to another. The rule stays to catch one coming back.

## Reading a result

Read every result with `/statechart`, on a copy of `model/videoThumbnail.ts` and `model/videoThumbnail.view.ts` in a `mktemp -d` (set `CODE_2024 = 1` there to see the 2024 paths). It gives each broken rule's shortest path as numbered steps in this model's words: "a message with the video mounts, or its local video path changes", "the disk check answers", "the extraction taken from the queue starts", "the video version read before a retry answers", "the frame extraction finishes". The full graph is over the chart budget, so it draws only bug paths.

Then replay the path against the real code in `app/lib/methods/__tests__/videoThumbnail.test.ts`: it mocks `getInfoAsync`, `moveAsync` and `getThumbnailAsync` and has a `deferred()` helper. Each `thumbnailEffectRuns` is a `loadVideoThumbnail(uri)` call; each `versionCheckSettles`, `diskCheckSettles` and `extractionStarts` resolves or rejects a `getInfoAsync` (on the video URI for a version read, with `size` and `modificationTime`; on the `.thumbnail.jpg` path for the disk check); each `extractionSettles` resolves or rejects a deferred `getThumbnailAsync` or `moveAsync`; `mediaCacheCleared` is `resetVideoThumbnails()` with the mocked disk emptied. For eligibility paths, drive `getThumbnailSource` through the `Video` component in a component test with `useMediaAutoDownload` mocked.

If the path replays, the bug is in the code: fix the code, mirror the fix in the model, and rerun. If a step cannot happen in the code (the model splits one synchronous run, or misses a guard), the model is wrong: fix it to match the code and rerun. Never weaken a rule to make it pass.

## Changing the verified code on purpose

When a diff changes covered code, mirror it in the model (each model function is named after the code it mirrors: `loadVideoThumbnail`, `isCurrentRequest`, `getThumbnailAsync`, `getVideoVersion`, `isSameVideoVersion`, `resetVideoThumbnails`, `settleRequest` for the `.catch(...).then(...)` handlers, `getThumbnailSource`, `isPlayable`, `runOnScreenFirst`, `findNextExtractionIndex`, `startNextExtraction`, `waitingExtractions`, `isExtracting` and `isOnScreen` for the extraction queue), update the `ANCHORS` in `check.sh` to the new lines, and update any mutant whose text moved. `isEligible`, `frameTriedOnCurrentFile`, `currentRequestExtractedCurrentFile`, `extractedForOldGeneration`, `owedCompleteFileThumbnail` and `startedOffScreenOverOnScreen` are the rules' bookkeeping, not mirrors: they read the disk, the screen and the history, not the code's state (`startedOffScreenOverOnScreen` reads `messageOnScreen` directly, not through the `isOnScreen` mirror). Change them only when the product decision changes. Then rerun `check.sh --model` and `liveness.sh`, and read every change in their output with `/statechart`.

## Scope and assumptions

- Bounds: two video URIs, three effect runs in total, two request slots per video, one Clear cache, every outcome of every async call. A pass covers this model, not every number of videos or mounts. `pendingEntrySettles` is checked with two effect runs (`MAX_EFFECTS = 2`), because TLC's liveness check on three runs takes minutes: two runs still reach a request settling across Clear cache, a retry after a failure, and a request waiting behind a running extraction. A queue that stops with more requests is caught by the invariant `queueNeverStalls` and by `NoDeadlock` at three runs.
- One step per JS task: a `.then` continuation runs with no other app event in between, as on the JS thread. `extractionStarts` is its own step even though, with an idle queue, the task starts in the same microtask flush as the disk check; that only adds orders, so it cannot hide a bug. Clear cache is one step: the app shows `ROOT_LOADING` from before `deleteMediaFiles` until after the reset, so no message mounts in between.
- The version read inside the queue and the decoder opening the file are one step: a download or decryption cannot finish between `getVideoVersion` in `extractThumbnail` and `getThumbnailAsync` reading the file. This is an accepted window of one native round trip; inside it, a download that completes leaves a failed decode recorded with the older version, and the next mount decodes the complete file a second time. The wait in the queue is not part of that step: a download can finish there, and `oneExtractionPerVideoVersion` holds across it.
- One partial version: a partial file that grows but stays partial keeps its version in the model, so a retry on a grown partial file is not explored. Each such retry is on a new version, so it cannot break `oneExtractionPerVideoVersion`.
- Download status goes back from `downloaded` only through Clear cache, and a file never becomes encrypted again. A file is `encrypted` only from the start or after a download that finishes while the message is still encrypted; a partial file is not split into encrypted and plain bytes, since finishing the download changes its version anyway. Clear cache is the only deletion modeled; it also stops in-flight downloads.
- One string per file: the local `title_link` of a video is the same string from `downloadAsync`, `getInfoAsync` and the database, so no two URIs share a `getVideoThumbnailPath`. One request's disk check always settles before its own extraction is queued. `moveAsync` overwrites an existing file on iOS (`removeFile` first) and Android (`renameTo`).
- iOS downloads land at the path only when complete; the model's partial file is the Android behavior, a superset of iOS.
- Listeners are modeled as what subscribers last read (`subscribersSeeReady`), updated by `setEntry` and `resetVideoThumbnails`. Writing `pending` with `entries.set` does not notify, which is safe because `getCachedVideoThumbnail` returns `null` for both `pending` and `failed`.
- Not covered: React rendering beyond the subscription, several mounts of one message with different views at once (the model keeps the latest mount's view; `otherCopyMountsDuringDecryption` is the one such case modeled), an encrypted file that `decryptFile` deletes on a checksum mismatch, a failed download that leaves an HTTP error body at the path, two different files with the same size and `modificationTime` at one path, and the contents of the extracted frame.
- On screen: one message per video, so two requests for one video (before and after Clear cache, or from `otherCopyMountsDuringDecryption`) read the same on-screen state; two copies of one message, one on screen and one off, are not modeled. The set that `useMessagesOnScreen` fills is read through `isMessageOnScreen` as one boolean per message. The Room list is an `AnimatedLegendList` (`@legendapp/list`), which calls each pair's `onViewableItemsChanged` with every viewable item whenever any item enters or leaves view, and keeps a separate viewability state per `viewabilityConfig.id` (`messages-on-screen`, `floating-date`), so the callback's clear-and-refill keeps the set equal to the rows on screen; the viewability thresholds, several Room lists tracked at once (`trackMessagesOnScreen`) and the order within the on-screen requests are not checked: `extractsOnScreenFirst` asks only that an on-screen request goes first, not which one.
- `isPlayable` is modeled with one supported and one unsupported type; the iOS/Android lists in `SUPPORTED_TYPES` are not enumerated. `_onPress` uses the same `isPlayable` but is not modeled.

## Coverage record

| Code (look up by name)                                                                                                                                                                                                                                                                                                                       | Model                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/lib/methods/videoThumbnail.ts`: `loadVideoThumbnail`, `isCurrentRequest`, `resolveThumbnail`, `getVideoVersion`, `isSameVideoVersion`, `runOnScreenFirst`, `findNextExtractionIndex`, `startNextExtraction`, `waitingExtractions`, `isExtracting`, `extractThumbnail`, `resetVideoThumbnails`, `setEntry`, `entries`, `cacheGeneration` | `loadVideoThumbnail`, `isCurrentRequest`, `versionCheckSettles`, `diskCheckSettles`, `extractionStarts`, `extractionSettles`, `settleRequest`, `runOnScreenFirst`, `findNextExtractionIndex`, `startNextExtraction`, `waitingExtractions`, `isExtracting`, `getVideoVersion`, `isSameVideoVersion`, `getThumbnailAsync`, `resetVideoThumbnails` |
| `app/containers/message/hooks/useVideoThumbnail.ts`: `useVideoThumbnail` effect (with its `isOnScreen` closure) and `useSyncExternalStore`                                                                                                                                                                                                   | `thumbnailEffectRuns`, `isOnScreen`, `subscribersSeeReady`                                                                                                                                                                                                                                                                                      |
| `app/lib/methods/messagesOnScreen.ts`: `isMessageOnScreen`, `trackMessagesOnScreen`; `app/views/RoomView/List/hooks/useMessagesOnScreen.ts`: `onViewableItemsChanged`; `app/views/RoomView/List/components/List.tsx`: the `viewabilityConfigCallbackPairs` it joins and passes to `AnimatedLegendList`                                       | `messageOnScreen`, `messageScrollsOnOrOffScreen`                                                                                                                                                                                                                                                                                                |
| `app/containers/message/components/Attachments/Video.tsx`: `getThumbnailSource`, `isPlayable`, `Thumbnail` (its `useMessageId`)                                                                                                                                                                                                              | `getThumbnailSource`, `isPlayable`                                                                                                                                                                                                                                                                                                              |
| `app/containers/message/hooks/useMediaAutoDownload.tsx`: `isEncrypted`, the `title_link` override after download, `checkCache`                                                                                                                                                                                                               | `encrypted`, `fileDecrypted`, `otherCopyMountsDuringDecryption`, `downloadFinishes`, `messageRemountsOnCachedFile`                                                                                                                                                                                                                              |
| `app/lib/methods/handleMediaDownload.ts`: `downloadMediaFile` (with the `addFileToDecryptFileQueue` call), `getMediaCache`, `cancelDownload`, `deleteMediaFiles`; `app/lib/methods/clearCache.ts`: `clearCacheAndReconnect`                                                                                                                  | `videoFile`, `downloading`, `thumbnailOnDisk`, `downloadStarts`, `downloadCancelled`, `mediaCacheCleared`                                                                                                                                                                                                                                       |

Sync commit: `d0ba758b4d` (feat: render the room message list with a non-inverted LegendList). Move it forward only after you confirm, by reading the covered code at the new commit, that the model still describes it and `check.sh` passes there.
