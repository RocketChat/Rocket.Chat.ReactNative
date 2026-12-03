---
name: verify-animated-emoji
description: Model check with tla-ts of the animated custom emoji lifecycle in the patched react-native-enriched-markdown (iOS ENRMImageAttachment animation loop, Android ImageSpan attach listener, the originalCache entry that holds the still with its animated bytes, AnimatedImageDecoder): an emoji in the window animates in top-level text and in quotes across scroll out/in, recycle, edit and cache eviction; it stops off-window; replaced spans are not kept by listeners; animated bytes are cached only where they decode. Use when changing patches/react-native-enriched-markdown+*.patch, bumping react-native-enriched-markdown, or changing how app/containers/markdown or the RoomView list mounts, clips or recycles messages.
metadata:
  covers:
    - patches/react-native-enriched-markdown+1.2.0.patch
    - package.json
    - pnpm-lock.yaml
    - app/containers/markdown/index.tsx
    - app/views/RoomView/List/components/List.tsx
  check: SKIP_KNOWN=1 "$SKILL_DIR/run.sh"
---

# Verify the animated custom emoji lifecycle

## The properties

A custom emoji whose image is an animated GIF or WebP is drawn by the patched `react-native-enriched-markdown` (`patches/react-native-enriched-markdown+1.2.0.patch`). The app renders it through `EnrichedMarkdownText` with `flavor='github'` (`app/containers/markdown/index.tsx:61-65`), which mounts the multi-segment native `EnrichedMarkdown` component (`node_modules/react-native-enriched-markdown/src/native/EnrichedMarkdownText.tsx:588-597`). Paths below without a prefix are under `node_modules/react-native-enriched-markdown/`; Android paths are under `android/src/main/java/com/swmansion/enriched/markdown/`.

1. **`frozenOnScreen`** (leads-to, iOS and Android): an animated emoji whose text view is in the window eventually animates, in top-level text and in a quote, across scroll out, scroll back, recycle, edit, (Android) cache eviction and task-list toggle. On Android this applies at API 28+ only, because lower levels cannot decode the animation. **Harm:** the emoji sits frozen on one frame while the user looks at it.
2. **`animatingOffScreen`** (iOS, leads-to) and **`noAnimationOnDetachedView`** (Android, invariant): an animated emoji with no host in the window stops its decode loop. **Harm:** CPU and battery spent on frames no one sees.
3. **`listenerOnlyWhileHosted`** (Android, invariant): an `ImageSpan`'s `hostAttachListener` is registered on a `TextView` only while that view's text still holds the span. **`staleListenerReleasedOnNextAttachEvent`** (Android, step property) is the weaker form: the next attach or detach of the view releases every listener of a span it no longer holds. **Harm:** the replaced span and its decoded drawable stay in memory.
4. **`animatedBytesCachedOnlyWhenDecodable`** (Android, invariant): animated source bytes sit in the `originalCache` entry, or in a span's `pendingAnimatedSource`, only when the API level can decode them (28+). The model checks API level 26 (standing for 24-27) and 28. **Harm:** cache memory that nothing reads.
5. **`isAnimatingMatchesOneLiveLoop`** (iOS, invariant): `isAnimating` is YES exactly while one decode loop of the current generation runs. If it broke, a stopped loop could never restart (frozen), or two loops would decode at once.

## How it checks

Tool: tla-ts 0.0.10, which compiles a TypeScript model to TLA+ and runs the TLC model checker on Node. The question is whether window, redraw, frame, download, decode and eviction events can arrive in an order that freezes or leaks, so a model checker over a small model fits. The real code is native Objective-C and Kotlin inside a patched dependency. Tests do not reach it, and device replay needs a device.

- `model/ios-animated-emoji.ts`: one message row, an `EnrichedMarkdown` with two text views. `top` is a top-level `EnrichedMarkdownInternalText` segment. `quote` is an `EnrichedMarkdownInternalText` inside an `ENRMBlockquoteContainerView` segment. Each holds one inline animated `ENRMImageAttachment`. Each action is one main-thread step:
  - `imageLoads(host)`: `handleLoadedImage` → `processAndApplyImage` → `setLoadedImage` (generation +1, `isAnimating = NO`) → `refreshDisplay`, which invalidates the text view only once `imageForBounds` has told the attachment its container (`ios/attachments/ENRMImageAttachment.m:333-364,366-415,246-253,498-528,554-562`). The async scale and the main-queue apply are folded into one step.
  - `draw(host)`: UIKit draws a text view that is in the window and needs display, which calls `imageForBounds:` → adds the container to `displayedContainers` → `startAnimationIfDisplayed`. That sets `isAnimating = YES` and dispatches `CGAnimateImageDataWithBlock` with the current generation (`ENRMImageAttachment.m:224-244,267-287`).
  - `liveLoopFrame(host)`: `showAnimationFrame` for the current generation. With no text view in the window (`displayingTextViewsInWindow`, `:255-265`), it saves `resumeFrameIndex`, sets `isAnimating = NO` and stops. Otherwise it invalidates the text views that show the emoji (`:289-312`).
  - `staleLoopFrame(host)`: a loop of an old generation, or of a released attachment (`weakSelf` nil), stops at its next frame (`:283,291-292`).
  - `rowLeavesWindow` / `rowEntersWindow`: `EnrichedMarkdown didMoveToWindow` (`ios/EnrichedMarkdown.mm:1701-1726`). On leaving it sets `_needsWindowAttachRefresh`. On entering it calls `ENRMRefreshTextViewAfterWindowAttach` (`ios/utils/ENRMUIKit.h:337-358`, which ends in `setNeedsDisplay`) only for top-level `EnrichedMarkdownInternalText` segments (`EnrichedMarkdown.mm:1709-1716`). A quote is an `ENRMBlockquoteContainerView` segment (`EnrichedMarkdown.mm:403-421`). Under the window-entry redraw rule (see Abstractions), entering also marks both text views as needing display.
  - `recycle`: only while out of the window. `prepareForRecycle` removes every segment (`EnrichedMarkdown.mm:1728-1745`), and reuse builds fresh attachments (`ENRMImageAttachment.m:102-112`) set through `applyAttributedText` → `setNeedsDisplay` (`ios/views/EnrichedMarkdownInternalText.m:85-108`; quote children `ios/segments/ENRMBlockquoteContainerView.mm:207-226`).
  - `messageEdited`: the same fresh attachments, in or out of the window.
- `model/android-animated-emoji.ts`: one `EnrichedMarkdownInternalText` `tv`. Top-level and quote text are built and registered by the same `SegmentViewCreators.createTextView` / `updateTextView` (`segments/SegmentViewCreators.kt:88-106,124-131`, called for quotes from `segments/BlockquoteContainerView.kt:297,330`), so one view stands for both. There is one emoji URL, and spans `s1..s3` are successive `ImageSpan` instances for it. Actions:
  - `renderBuildsSpan(span)`: the render runs on `EnrichedMarkdown`'s executor (`EnrichedMarkdown.kt:632-646`) and builds a new span. Its `init` → `loadImage` → `ImageDownloader.downloadOriginal` → `fetch` (`spans/ImageSpan.kt:225-241`, `utils/text/ImageDownloader.kt:108-136`). A `getOriginalImage` hit calls back synchronously with the cached `OriginalImage`, still and bytes together (`ImageDownloader.kt:124-127`), into `handleLoadResult` while `viewRef` is still null. On a miss the span's callback joins the request's `inFlight` list, or starts a new request (`:129-136`).
  - `segmentsApplied(span)`: on main, `applyStyledText` sets `tv.text`. `AccessibleMarkdownTextView.setText` first calls `ImageSpan.releaseHostedBy(this)`, so every span of the old text runs `releaseHost`: `animation?.stop()` and remove its `hostAttachListener` (`accessibility/AccessibleMarkdownTextView.kt:44-55`, `ImageSpan.kt:173-176,712-716`). Then `registerTextView` runs: if the span already has an animation it follows `tv`'s attach state and starts when attached, then it calls `decodeAnimationOnceHosted` (`SegmentViewCreators.kt:104-105,129-130`, `ImageSpan.kt:397-425`).
  - `taskToggleReappliesSpan`: a task-list toggle sets `tv.text` to a `SpannableStringBuilder` copy that holds the same span objects, so `setText` releases the hosted span and `registerTextView` registers it again, restarting its animation (`utils/text/interaction/TaskListTapUtils.kt:109,206-215`). A user event, not fair.
  - `downloadCompletes` / `downloadCallbacksRun`: `onResponse` decodes the still and builds `OriginalImage(still, bytes if isDecodableAnimation)`, where `isDecodableAnimation` is false below API 28 (`ImageDownloader.kt:44-53,166-187`). It calls `putOriginal`, then `dispatchCallbacks` removes the `inFlight` list and posts it to main with that same `OriginalImage` (`:185-186,259-266`). On main every callback runs `handleLoadResult` (`ImageSpan.kt:243-247`). A span built after the post, once the entry is evicted, waits for a new request (state `waiting`: `no` / `inFlight` / `posted`).
  - `handleLoadResult` (helper): stores `image.animatedSource` in `pendingAnimatedSource`, shows the still, then calls `decodeAnimationOnceHosted` (`ImageSpan.kt:243-247`).
  - `decodeAnimationOnceHosted` (helper): returns early if a decode was already requested, `viewRef` is null, there is no still, or `pendingAnimatedSource` is null. Otherwise it sets `animationDecodeRequested`, clears `pendingAnimatedSource` and decodes. Below API 28 `AnimatedImageDecoder.decode` calls back `null` synchronously (`ImageSpan.kt:249-256`, `utils/text/AnimatedImageDecoder.kt:19-33`).
  - `decodeFinishes(span)`: the decode callback runs `showDrawable(animated)`. It returns there unless `tv` still hosts the span (`isHostedBy`); a hosted span then runs `followHostAttachState(view)`, and `start()` if `view.isAttachedToWindow` (`ImageSpan.kt:256-264`).
  - `tvDetached` / `tvAttachedAgain`: `hostAttachListener` (`ImageSpan.kt:147-161`). On detach it calls `stop()` and removes itself if the span is not hosted. On attach it calls `start()` if hosted, else removes itself.
  - `frameInvalidates(span)`: `animationCallback.invalidateDrawable` stops a span that is not hosted and removes its listener (`ImageSpan.kt:119-129`).
  - `originalEvicted`: other images evict the one 40 MB `originalCache` entry, still and bytes together (`utils/text/ImageCache.kt:7-10,13,18-24`), at any time.
  - `spanCollected(span)`: a span nothing references any more is collected, so its id can stand for a new span.
- `model/*.view.ts`: chart labels for `/statechart`.
- `run.sh`: copies each model to `.scratch/verify-animated-emoji/run-<mode>/<platform>/`, writes the mode file (`ios-mode.ts` with `UIKIT_REDRAWS_ON_WINDOW_ENTRY`, or `android-mode.ts` with `API_LEVEL`), compiles it, and checks each property in its own TLC run. The platforms are `ios`, `android-api26` and `android-api28`.

### Abstractions

- **iOS window-entry redraw rule (observed, flag `UIKIT_REDRAWS_ON_WINDOW_ENTRY`, default `true`):** when a row re-enters the window, UIKit redraws every text view in it, quotes included, so `imageForBounds:` runs again and restarts a stopped loop. This was seen on an iOS 26 simulator: an animated emoji in a quote resumed after its row scrolled out and back, and after a pushed screen was popped. The code's own `didMoveToWindow` refresh covers only top-level segments, so the quote relies on this UIKit behaviour alone. `UIKIT_REDRAWS_ON_WINDOW_ENTRY=false ./run.sh` explores the opposite rule (the layer keeps its last contents until something invalidates it). Then `frozenOnScreen` fails for the quote: load, draw, leave the window, the loop stops, re-enter, and nothing redraws the quote. If an older iOS version or a device turns out to keep the stale layer, that failure is a real bug.
- **Consequence of the rule:** with the flag on, the model cannot tell whether `didMoveToWindow`'s own refresh of top-level segments runs. Removing it still passes. With the flag off, removing it fails for the top-level emoji too.
- **Android drawing:** frames advance only while the drawable is drawn. On a hardware canvas `AnimatedImageDrawable` is animated by the RenderThread and does not call `invalidateSelf` per frame, so `frameInvalidates` is possible but not fair. The model never relies on it for cleanup.
- Generations are not counted. A loop is either live (it captured the current `animationGeneration`) or stale.
- The GIF loops forever. A finite `loopCount` that ends the loop with `isAnimating == YES` is not modelled.
- The Android model has one request key, one `TextView`, three span ids and at most one render in flight. `postToMain` drops superseded renders (`EnrichedMarkdown.kt:887-894`), and the model does not build a second span before the first is applied.
- The emoji is an animated GIF or WebP, so `isDecodableAnimation` depends only on the API level. All responses for the key carry the same image.
- Fairness: image loads, draws, frame callbacks, posted download callbacks, decode callbacks and applying a render to the view eventually happen. User events (window in and out, edits, recycles, task-list toggles), evictions and `invalidateSelf` do not.
- Inline emoji only: an inline attachment always processes at `cachedHeight`, so `processAndApplyImage` never re-runs at a new width. Block images are not modelled.

### Not modelled

- Load or decode failures (failure chip; `AnimatedImageDecoder` OOM → `null`), which show a still by design. No property says a span that waits for a download eventually shows something: a lost callback would leave it loading, and the check would pass.
- Tables (`TableContainerView` cell text views and their `onImageLoaded`), the non-GFM `EnrichedMarkdownText` component, local (non-http) image URLs, and macOS.
- A row that is off screen but still in the window (not clipped). It counts as in the window and keeps animating there.
- Memory sizes: the model says whether bytes are cached, not how many.
- Whether React Native or react-native-screens removes a row from the window in a given flow. The model takes "leaves the window" as an event.

## Run it

```bash
.claude/skills/verify-animated-emoji/run.sh                     # every finding fails the run
SKIP_KNOWN=1 .claude/skills/verify-animated-emoji/run.sh        # excuse known findings (none open); use this to judge a change
PLATFORMS=ios .claude/skills/verify-animated-emoji/run.sh       # one platform: ios, android-api26, android-api28
IOS_MODEL=/abs/variant.ts ANDROID_MODEL=/abs/variant.ts SKIP_KNOWN=1 .claude/skills/verify-animated-emoji/run.sh   # an edited copy
UIKIT_REDRAWS_ON_WINDOW_ENTRY=false PLATFORMS=ios .claude/skills/verify-animated-emoji/run.sh   # the opposite iOS redraw rule; frozenOnScreen fails
```

It needs `pnpm`, because it runs `pnpm dlx tla-ts@0.0.10`. It takes about 15 seconds and explores 452 distinct states on iOS, 752 on Android API 26 and 1,538 on Android API 28. Exit 0 means every property holds, 1 means one breaks, and 2 means a model does not compile.

Each property prints `PASS <platform> <name> (states)` or `FAIL <platform> <name>`, then the action trace (a lasso, or a final stuttering state, for leads-to), then `matches known findings: <names>` or `none (new)`.

Read every result with `/statechart`. Run it on the `<model>.ts` in `.scratch/verify-animated-emoji/run-<mode>/<platform>/`; the view file and mode file are copied beside it. It writes each broken rule's path as plain steps and draws the chart.

### Breaks that must fail

After changing a model, apply each break to a copy (`IOS_MODEL` / `ANDROID_MODEL`) and confirm it fails as listed, with `SKIP_KNOWN=1`:

- Android, `deliverTo` passes `cachedEntryHasBytes` instead of the bytes in the posted image (the callback re-reads the cache): `frozenOnScreen` fails at API 28.
- Android, an extra action evicts the bytes alone while the still stays cached (two separate caches): `frozenOnScreen` fails at API 28.
- Android, `handleLoadResult` drops the bytes (`pendingBytes[span] = false`): `frozenOnScreen` fails at API 28.
- Android, `responseKeepsBytes = true` on every API level: `animatedBytesCachedOnlyWhenDecodable` fails at API 26.
- Android, `decodeFinishes` drops the `hosted(span)` check (listener and start for a replaced span): `listenerOnlyWhileHosted` fails at API 28.
- Android, `segmentsApplied` keeps the old span's listener (no `listener[hostedSpan] = false`): `listenerOnlyWhileHosted` fails at API 28.
- Android, `segmentsApplied` does not stop the old span (no `running[hostedSpan] = false`): `noAnimationOnDetachedView` fails at API 28.
- Android, `taskToggleReappliesSpan` does not follow and restart an already animated span (`registerTextView` without the `animation?.let` branch): `frozenOnScreen` fails at API 28.
- iOS, `rowEntersWindow` marks nothing as needing display: `frozenOnScreen` fails.

## Known findings

None open. `KNOWN_FINDINGS` in `run.sh` is empty, so `SKIP_KNOWN=1` excuses nothing.

When the check finds a bug that won't be fixed in the same change, do these steps:

1. Add a ghost variable, or a skip flag on the property.
2. Add its `SKIP_*` constant to the mode file writer in `run.sh`, its name to `KNOWN_FINDINGS`, and a label rule in `label_known`.
3. List it here with its path.

When its fix lands, delete all of that.

## Real bug or modeling error?

A failure is a modeling error only when the model disagrees with the code. Check, in order:

1. **Replay it against the code.** For every step of the trace, open the cited line and confirm that the code path makes that step happen. A step that cannot happen is a modeling error. Fix the model and say which step was wrong. If the change touches visible behaviour and a device is available, confirm the replay on a `simfleet` lane with `evidence-video`, using a message with an animated custom emoji in text and in a quote.
2. **Atomicity.** Each action must be one run of main-thread code, or one executor task. If the patch adds a hop (`dispatch_async`, `post`, `executor.execute`), split the action.
3. **Assumptions.** iOS quote animation after window re-entry depends on the redraw rule above, and the Android cleanup paths depend on the hardware-canvas rule. If one of these is wrong on a device, change the model, not the property.

Never weaken a property or drop an action to make a check pass.

## Coverage and sync

Last confirmed to describe the code at commit `4ada25faca` (branch `feat/enriched-markdown-from-msg`), with `react-native-enriched-markdown` 1.2.0 plus `patches/react-native-enriched-markdown+1.2.0.patch`. Covered:

- iOS: `ios/attachments/ENRMImageAttachment.m` (`imageForBounds:`, `setLoadedImage`, `displayingTextViewsInWindow`, `startAnimationIfDisplayed`, `showAnimationFrame`, `handleLoadedImage`, `processAndApplyImage`, `refreshDisplay*`, `fetchAssociatedTextView`); `ios/EnrichedMarkdown.mm` (`didMoveToWindow`, `prepareForRecycle`, blockquote segment handler); `ios/utils/ENRMUIKit.h` (`ENRMRefreshTextViewLayout`, `ENRMRefreshTextViewAfterWindowAttach`); `ios/views/EnrichedMarkdownInternalText.m` (`applyAttributedText`); `ios/segments/ENRMBlockquoteContainerView.mm` (child text views); `ios/utils/ENRMImageDownloader.m` (`ENRMAnimatedImage`).
- Android: `spans/ImageSpan.kt` (`animationCallback`, `hostAttachListener`, `isHostedBy`, `followHostAttachState`, `releaseHost`, `releaseHostedBy`, `loadImage`, `handleLoadResult`, `pendingAnimatedSource`, `decodeAnimationOnceHosted`, `showDrawable`, `registerTextView`); `utils/text/ImageCache.kt` (`OriginalImage`, `originalCache`, `getOriginalImage`, `putOriginal`); `utils/text/ImageDownloader.kt` (`downloadOriginal`, `fetch`, `isDecodableAnimation`, `dispatchCallbacks`); `utils/text/AnimatedImageDecoder.kt`; `accessibility/AccessibleMarkdownTextView.kt` (`setText`); `segments/SegmentViewCreators.kt` and `segments/BlockquoteContainerView.kt` (registration); `utils/text/interaction/TaskListTapUtils.kt` (re-registration after a toggle); `EnrichedMarkdown.kt` (`scheduleRender`, `postToMain`).
- App: `app/containers/markdown/index.tsx` (`flavor='github'`), and `app/views/RoomView/List/components/List.tsx` (`removeClippedSubviews` at `:82`, virtualization).

The patch file is what changes these files. To see whether the check needs another look:

```bash
git diff 4ada25faca -- patches/ package.json pnpm-lock.yaml app/containers/markdown/index.tsx app/views/RoomView/List/components/List.tsx
```

When the diff is non-empty, read the changed hunks of the covered functions and update the models. Then rerun with and without `SKIP_KNOWN=1`, replay any new trace against the code, and only then move the sync commit forward. `/maintain-formal-verification-skill` walks through this.
