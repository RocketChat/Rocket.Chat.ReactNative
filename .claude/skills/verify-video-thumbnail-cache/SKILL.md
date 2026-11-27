---
name: verify-video-thumbnail-cache
description: Model-checks the video thumbnail cache (loadVideoThumbnail, runSerially and resolveThumbnail in app/lib/methods/videoThumbnail.ts, useVideoThumbnail, and getThumbnailSource in the message Video attachment) over every order of message mounts and re-renders, downloads that finish or are cancelled, cache hits on the video file, Clear cache, decryption, disk checks and frame extractions that settle or fail. Use before merging a change to those files or to the media download cache, or when a video frame is extracted twice, extractions pile up, a failed thumbnail retries or hangs, a thumbnail shows blank, or a frame is extracted from a remote, partly downloaded, encrypted or unsupported video.
metadata:
  covers:
    - app/lib/methods/videoThumbnail.ts
    - app/containers/message/hooks/useVideoThumbnail.ts
    - app/containers/message/components/Attachments/Video.tsx
    - app/containers/message/hooks/useMediaAutoDownload.tsx
    - app/lib/methods/handleMediaDownload.ts
    - app/lib/methods/clearCache.ts
  check: $SKILL_DIR/check.sh
---

# Verify the video thumbnail cache

One tla-ts model, `model/videoThumbnail.ts`, checked by TLC over every order of its events. It holds two video URIs (`v1`, `v2`). Each starts in every combination of download status (`notDownloaded`, `loading`, `downloaded`), still encrypted or not (`currentFile.e2e === 'pending'`), `title_link` under `LOCAL_DOCUMENT_DIRECTORY` or not, `video_type` (`video/mp4`, an unsupported `video/webm`, or none), the video file on disk (`absent`, `partial`, `complete`), a download in flight or not, and the `<video>.thumbnail.jpg` file on disk or not, limited by `consistentStart` (a download in flight has a partial file, a downloaded status has a complete file, a thumbnail file has a complete video next to it). `status` is the view of the message that is mounted now; the disk and the download are shared by every mount. The events are:

- `thumbnailEffectRuns`: a message with the video mounts or re-renders and the `useVideoThumbnail` effect runs. It calls `loadVideoThumbnail` only when the model's mirror of `getThumbnailSource` returns a source. At most `MAX_EFFECTS = 3` runs in total, spread over both videos in every way.
- `downloadStarts` (the Android legacy `downloadResumableTask` in expo-file-system writes into the target path as bytes arrive, so the file is `partial` from the start), `downloadCancelled` (`networkTaskCancelAsync` cancels the call and leaves the partial file), `downloadFinishes` (which also moves `title_link` into the document directory, as `useMediaAutoDownload` does with `setFileOverrides`), and `fileDecrypted`.
- `messageRemountsOnCachedFile`: a message with the video mounts again and `checkCache` in `useMediaAutoDownload` finds the video path on disk (`getMediaCache` is `getInfoAsync`, which says `exists` for a partial file): status `downloaded`, `title_link` local. `checkCache` runs before `isDownloadActive`.
- `mediaCacheCleared`: Clear cache in Settings (`clearCacheAndReconnect`): `deleteMediaFiles` deletes the server's media folder, thumbnails included, and the database reset brings messages back with a remote `title_link`. The module's `entries`, queue and in-flight work survive, because the JS bundle does not reload. At most once.
- `diskCheckSettles`: `FileSystem.getInfoAsync(<video>.thumbnail.jpg)` answers from the disk (exists or missing), or rejects.
- `extractionStarts`: `runSerially` starts the next queued task once the run before it settled (`extractionQueueTail.then(task)`).
- `extractionSettles`: `getThumbnailAsync` + `moveAsync` save the frame (only while the video file exists; it writes the thumbnail file), or one of them rejects.

The disk check, the queue start and the extraction settle are `@fair`: they happen eventually unless something stops them.

`PARTIAL_FILE_CACHE_HITS = 0` limits cache hits to complete files and `CACHE_CLEARS = 0` turns off Clear cache. `check.sh` sets both to 0 for the run that shows every other rule holds, for the 2024 counter-model and for the mutants, so the open bugs below do not mask them.

`CODE_2024 = 1` switches the effect to the 2024 `Thumbnail` (`git show c34a1101cd -- app/containers/message/Components/Attachments/Video.tsx`): `getThumbnailAsync(url)` in every mount's effect, on whatever URL the attachment has, with no cache and no queue.

## Rules

| Rule                                       | Plain sentence                                                                                                                 | Harm when broken                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `oneExtractionPerVideo`                    | Each video URI gets at most one frame extraction (`getThumbnailAsync`) for the life of the module.                             | Scrolling a Room re-decodes the same video again and again.                |
| `oneExtractionAtATime`                     | At most one frame extraction runs at a time.                                                                                   | Several videos decode at once and the Room stutters or runs out of memory. |
| `failsOnlyOnOwnError`                      | A video's thumbnail fails only because its own disk check, extraction or move failed, never because an earlier one did.        | One broken video stops every later thumbnail (the queue stalls).           |
| `failedNeverRetries`                       | A video whose thumbnail failed is never extracted again in the session.                                                        | A broken video is decoded on every mount.                                  |
| `callersNeverReject`                       | No caller of `loadVideoThumbnail` gets a rejected promise; a failure resolves `null`.                                          | Unhandled rejections from the hook's effect.                               |
| `callerWaiting` (`@leadsTo callerSettled`) | Every caller waiting on a video's request, and the video's `pending` entry, settles eventually.                                | A thumbnail spinner or placeholder that never resolves.                    |
| `extractsOnlyEligibleVideos`               | A frame is extracted only from a video that is downloaded, decrypted, in the app's document directory and of a supported type. | Decoding a remote URL (network use), a partial file or an encrypted file.  |
| `shownThumbnailIsOnDisk`                   | A message shows a video thumbnail only when the thumbnail file is on disk.                                                     | A blank frame where the video thumbnail should be.                         |

TLC also checks `NoDeadlock`: every state where nothing can happen has finished all its work (`nothingInFlight`).

## When to run it

Run it when a diff touches a file in `metadata.covers`, adds another caller of `loadVideoThumbnail` or `getThumbnailAsync`, or changes when `useMediaAutoDownload` sets `title_link` or `isEncrypted`. Look functions up by name; line numbers move.

## Run

From the repo root:

```sh
.claude/skills/verify-video-thumbnail-cache/check.sh   # about 5 min
```

The script:

1. Greps the covered files for the lines the model mirrors (the `ANCHORS` list). `DRIFT` means one is gone: the code changed under the model.
2. Copies the model into a fresh `mktemp -d` (printed as `Tool output:`) and runs `pnpm dlx tla-ts@0.0.10 videoThumbnail.ts` once per rule, with that rule alone exported, because TLC stops at the first broken rule.
3. Runs the 2024 counter-model and one mutant per guard. Each mutant puts back one bug in the model's mirror of the code and must be `CAUGHT` by its rule.

It exits 0 exactly when the output is:

```
BUG   current code: breaks extractsOnlyEligibleVideos shownThumbnailIsOnDisk
PASS  current code without partial-file cache hits or cache clears: every rule holds
KNOWN 2024 Video.tsx (getThumbnailAsync on every mount, no cache): breaks oneExtractionPerVideo oneExtractionAtATime extractsOnlyEligibleVideos
CAUGHT  mutant no-shared-request: oneExtractionPerVideo
CAUGHT  mutant failure-not-cached: failedNeverRetries
CAUGHT  mutant no-serial-queue: oneExtractionAtATime
CAUGHT  mutant tail-without-catch: failsOnlyOnOwnError
CAUGHT  mutant no-failure-handler-rejects: callersNeverReject
CAUGHT  mutant no-failure-handler-hangs: callerWaiting
CAUGHT  mutant source-ignores-download-status: extractsOnlyEligibleVideos
CAUGHT  mutant source-ignores-encryption: extractsOnlyEligibleVideos
CAUGHT  mutant source-ignores-document-directory: extractsOnlyEligibleVideos
CAUGHT  mutant source-ignores-type: extractsOnlyEligibleVideos
CAUGHT  mutant no-exists-check: shownThumbnailIsOnDisk
```

`BUG` lists the open bugs (`OPEN_BUGS` in `check.sh`), recorded so the check passes while they stay open:

- `extractsOnlyEligibleVideos`: on Android a message mounts again while its video is still downloading, or after a cancelled download; `checkCache` finds the partial file and reports `downloaded`, so `getThumbnailSource` hands the partial file to `loadVideoThumbnail`. When the extraction fails, the `failed` entry keeps the placeholder for the rest of the session.
- `shownThumbnailIsOnDisk`: a thumbnail is `ready`; Clear cache deletes it; the video downloads again to the same path, and `getCachedVideoThumbnail` returns the deleted file until the app restarts.

When a fix lands, mirror it in the model, set `OPEN_BUGS` to what still breaks (empty when none), and update the expected `current code` line.

`FAIL` means a rule's result changed. `MISSED` means a rule can no longer fail. `STALE` means a mutated text is gone from the model: update the mutant in `check.sh`. `ERROR` means the model did not compile or TLC stopped; read the `tlc.out` it names.

The mutants, as code changes in `app/lib/methods/videoThumbnail.ts` and `Video.tsx`: drop the `pending` branch that returns `entry.request`; drop the `failed` branch that returns `null`; call `task()` directly in `runSerially`; set `extractionQueueTail = run` without `.catch`; drop the rejection handler of `resolveThumbnail(videoUri).then(...)` (checked for both rejections and the `pending` entry that never settles); drop each clause of `getThumbnailSource` (`status === 'downloaded'`, `!encrypted`, `startsWith(LOCAL_DOCUMENT_DIRECTORY)`, `isTypeSupported`); and return the thumbnail path in `resolveThumbnail` without checking `cached.exists`.

## Reading a result

Read every result with `/statechart`, on a copy of `model/videoThumbnail.ts` and `model/videoThumbnail.view.ts` in a `mktemp -d` (set `CODE_2024 = 1` there to see the 2024 paths). It gives each broken rule's shortest path as numbered steps in this model's words: "a message with the video mounts or re-renders", "the disk check answers", "the queue starts the frame extraction", "the frame extraction finishes". The full graph is over the chart budget, so it draws only bug paths.

Then replay the path against the real code in `app/lib/methods/__tests__/videoThumbnail.test.ts`: it mocks `getInfoAsync`, `moveAsync` and `getThumbnailAsync` and has a `deferred()` helper. Each `thumbnailEffectRuns` is a `loadVideoThumbnail(uri)` call, each `diskCheckSettles` resolves or rejects a deferred `getInfoAsync`, and each `extractionSettles` resolves or rejects a deferred `getThumbnailAsync` or `moveAsync`. For eligibility paths, drive `getThumbnailSource` through the `Video` component in a component test with `useMediaAutoDownload` mocked.

If the path replays, the bug is in the code: fix the code, mirror the fix in the model, and rerun. If a step cannot happen in the code (the model splits one synchronous run, or misses a guard), the model is wrong: fix it to match the code and rerun. Never weaken a rule to make it pass.

## Changing the verified code on purpose

When a diff changes covered code, mirror it in the model (each model function is named after the code it mirrors: `loadVideoThumbnail`, `getThumbnailAsync`, `settleRequest` for the `.then` handlers, `hasThumbnailSource` for `getThumbnailSource`, `extractionQueueTail` for the queue tail), update the `ANCHORS` in `check.sh` to the new lines, and update any mutant whose text moved. `isEligible` is the rule's statement of eligibility, not a mirror: it reads the disk (`videoFile === 'complete'`), not the message's `status`, and is captured when the request starts (`eligibleWhenRequested`). Change it only when the product decision changes. Then rerun `check.sh` and read every change in its output with `/statechart`.

## Scope and assumptions

- Bounds: two video URIs, three effect runs in total, every outcome of every async call. A pass covers this model, not every number of videos or mounts.
- One step per JS task: a `.then` continuation runs with no other app event in between, as on the JS thread. `extractionStarts` is its own step even though, with an idle queue, the task starts in the same microtask flush as the disk check; that only adds orders, so it cannot hide a bug.
- Download status goes back from `downloaded` only through Clear cache, and a file never becomes encrypted again. Clear cache is the only deletion modeled; it also stops in-flight downloads.
- One string per file: the local `title_link` of a video is the same string from `downloadAsync`, `getInfoAsync` and the database, with no query string, so no two URIs share a `getVideoThumbnailPath` and no disk check races another URI's extraction of the same thumbnail file. One URI's disk check always settles before its own extraction is queued. `moveAsync` overwrites an existing file on iOS (`removeFile` first) and Android (`renameTo`).
- iOS downloads land at the path only when complete; the model's partial file is the Android behavior, a superset of iOS.
- Not covered: listeners (`subscribeToVideoThumbnails`, `useSyncExternalStore` rendering), several mounts of one message with different views at once (the model keeps the latest mount's view), an encrypted file that `decryptFile` deletes on a checksum mismatch, a failed download that leaves an HTTP error body at the path, and the contents of the extracted frame.
- `isTypeSupported` is modeled with one supported and one unsupported type; the iOS/Android lists in `SUPPORTED_TYPES` are not enumerated.

## Coverage record

| Code (look up by name)                                                                                                                                                          | Model                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `app/lib/methods/videoThumbnail.ts`: `loadVideoThumbnail`, `resolveThumbnail`, `runSerially`, `extractThumbnail`, `setEntry`, `entries`, `extractionQueueTail`                  | `loadVideoThumbnail`, `diskCheckSettles`, `extractionStarts`, `extractionSettles`, `settleRequest`, `getThumbnailAsync` |
| `app/containers/message/hooks/useVideoThumbnail.ts`: `useVideoThumbnail` effect                                                                                                 | `thumbnailEffectRuns`                                                                                                   |
| `app/containers/message/components/Attachments/Video.tsx`: `getThumbnailSource`, `isTypeSupported`, `Thumbnail`                                                                 | `hasThumbnailSource`, `isTypeSupported`                                                                                 |
| `app/containers/message/hooks/useMediaAutoDownload.tsx`: `isEncrypted`, the `title_link` override after download, `checkCache`                                                  | `encrypted`, `fileDecrypted`, `downloadFinishes`, `messageRemountsOnCachedFile`                                         |
| `app/lib/methods/handleMediaDownload.ts`: `downloadMediaFile`, `getMediaCache`, `cancelDownload`, `deleteMediaFiles`; `app/lib/methods/clearCache.ts`: `clearCacheAndReconnect` | `videoFile`, `downloading`, `thumbnailOnDisk`, `downloadStarts`, `downloadCancelled`, `mediaCacheCleared`               |

Sync commit: `bce4129a84` (chore: add formal verification for video thumbnail cache); the covered code is unchanged since `0f8ddf3057` (feat: show video thumbnails in message attachments). Move it forward only after you confirm, by reading the covered code at the new commit, that the model still describes it and `check.sh` passes there.
