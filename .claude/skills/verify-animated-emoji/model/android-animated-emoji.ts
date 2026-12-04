import { API_LEVEL } from './android-mode';

/*
 * Android animated custom emoji lifecycle in the patched react-native-enriched-markdown, checked with tla-ts.
 * Paths are under node_modules/react-native-enriched-markdown/android/src/main/java/com/swmansion/enriched/markdown/
 * (sync commit in SKILL.md).
 *
 * One text view `tv` (an EnrichedMarkdownInternalText). A top-level text segment and a text segment inside a
 * quote are built and registered by the same code (segments/SegmentViewCreators.kt:88-106,124-131, called for
 * quotes from segments/BlockquoteContainerView.kt:297,330), so one view stands for both.
 * One emoji URL (one requestKey). Spans s1..s3 are successive ImageSpan instances for it: each render
 * builds new spans (renderer/NodeRenderer.kt:99-105), so an edit or a reused row hosts a new span.
 */

type Span = 's1' | 's2' | 's3';
type SpanPhase = 'free' | 'built' | 'applied';
type Source = 'none' | 'still' | 'animated';
// Where a span's fetch callback waits: in ImageDownloader.inFlight for a request, or posted to main with its response.
type Wait = 'no' | 'inFlight' | 'posted';

const SPANS = new Set<Span>(['s1', 's2', 's3']);

// tv.isAttachedToWindow
let tvAttached = true;
// The span tv.text holds (isHostedBy, ImageSpan.kt:163-166).
let hostedSpan: Span | 'none' = 'none';
// ImageCache originalCache entry for the requestKey: one OriginalImage holding the still and, for an
// animated format, its encoded bytes, so both are evicted together (utils/text/ImageCache.kt:7-10,18-24).
let originalCached = false;
let cachedEntryHasBytes = false;
// onResponse keeps the animated bytes in the OriginalImage only where they decode (isDecodableAnimation).
const responseKeepsBytes = API_LEVEL >= 28;

let phase: Record<Span, SpanPhase> = { s1: 'free', s2: 'free', s3: 'free' };
// The span's callback waits in inFlight (ImageDownloader.kt:129-136), then in the main-thread post that
// dispatchCallbacks queued with the response's OriginalImage, whatever the cache holds by then (:259-266).
let waiting: Record<Span, Wait> = { s1: 'no', s2: 'no', s3: 'no' };
// sourceDrawable: none, the still bitmap, or the decoded Animatable (ImageSpan.kt:107,280-294).
let source: Record<Span, Source> = { s1: 'none', s2: 'none', s3: 'none' };
// viewRef == tv (ImageSpan.kt:106,397-405).
let registered: Record<Span, boolean> = { s1: false, s2: false, s3: false };
// animationDecodeRequested (ImageSpan.kt:111).
let decodeRequested: Record<Span, boolean> = { s1: false, s2: false, s3: false };
// pendingAnimatedSource: the bytes handed over with the still, held until the decode is requested (ImageSpan.kt:113-114).
let pendingBytes: Record<Span, boolean> = { s1: false, s2: false, s3: false };
// AnimatedImageDecoder executor work whose main-thread callback has not run (AnimatedImageDecoder.kt:29-32).
let decodePending: Record<Span, boolean> = { s1: false, s2: false, s3: false };
// Animatable.isRunning of sourceDrawable.
let running: Record<Span, boolean> = { s1: false, s2: false, s3: false };
// hostAttachListener registered on tv (ImageSpan.kt:147-176).
let listener: Record<Span, boolean> = { s1: false, s2: false, s3: false };

const hosted = (span: Span) => hostedSpan === span;

// ImageSpan.kt:249-256 decodeAnimationOnceHosted and AnimatedImageDecoder.kt:25-28
const decodeAnimationOnceHosted = (span: Span) => {
	if (decodeRequested[span] || !registered[span]) return;
	if (source[span] === 'none') return;
	if (!pendingBytes[span]) return;
	decodeRequested[span] = true;
	pendingBytes[span] = false;
	if (API_LEVEL >= 28) {
		decodePending[span] = true;
	}
};

// ImageSpan.kt:243-247 handleLoadResult: keep the bytes that came with the still, showDrawable(still), decodeAnimationOnceHosted
const handleLoadResult = (span: Span, withBytes: boolean) => {
	pendingBytes[span] = withBytes;
	source[span] = 'still';
	decodeAnimationOnceHosted(span);
};

/** A render on EnrichedMarkdown's executor builds a new ImageSpan; its init runs loadImage → ImageDownloader.fetch (EnrichedMarkdown.kt:632-646, ImageSpan.kt:225-241, ImageDownloader.kt:108-136; a cache hit calls back synchronously, :124-127). */
export const renderBuildsSpan = (span: Span) => {
	if (phase[span] !== 'free') return;
	if ([...SPANS].some(other => phase[other] === 'built')) return;
	phase[span] = 'built';
	if (originalCached) {
		handleLoadResult(span, cachedEntryHasBytes);
	} else {
		waiting[span] = 'inFlight';
	}
};

/** @fair The render reaches main: applyStyledText sets tv.text, whose setText first releases every span of the old text (stop, remove its listener), then registerTextView follows tv and starts an already decoded animation (SegmentViewCreators.kt:104-105,129-130, AccessibleMarkdownTextView.kt:44-55, ImageSpan.kt:173-176,397-425,712-716). */
export const segmentsApplied = (span: Span) => {
	if (phase[span] !== 'built') return;
	phase[span] = 'applied';
	if (hostedSpan !== 'none') {
		listener[hostedSpan] = false;
		running[hostedSpan] = false;
	}
	hostedSpan = span;
	registered[span] = true;
	if (source[span] === 'animated') {
		listener[span] = true;
		if (tvAttached) running[span] = true;
	}
	decodeAnimationOnceHosted(span);
};

/** A task-list toggle sets tv.text to a copy holding the same span objects: setText releases them, then registerTextView re-registers the same span (TaskListTapUtils.kt:109,206-215). */
export const taskToggleReappliesSpan = () => {
	if (hostedSpan === 'none') return;
	const span = hostedSpan;
	listener[span] = false;
	running[span] = false;
	if (source[span] === 'animated') {
		listener[span] = true;
		if (tvAttached) running[span] = true;
	}
	decodeAnimationOnceHosted(span);
};

const postIfInFlight = (span: Span) => {
	if (waiting[span] === 'inFlight') waiting[span] = 'posted';
};

/** @fair The response arrives: the still is decoded, the OriginalImage (still, plus the animated bytes on API 28+ where they decode) is cached and posted to the callbacks (ImageDownloader.kt:44-53,166-187,259-266, ImageCache.kt:62-67). */
export const downloadCompletes = () => {
	if (![...SPANS].some(span => waiting[span] === 'inFlight')) return;
	originalCached = true;
	cachedEntryHasBytes = responseKeepsBytes;
	postIfInFlight('s1');
	postIfInFlight('s2');
	postIfInFlight('s3');
};

const deliverTo = (span: Span) => {
	if (waiting[span] !== 'posted') return;
	waiting[span] = 'no';
	handleLoadResult(span, responseKeepsBytes);
};

/** @fair The posted callbacks run on main: handleLoadResult for every waiting span (ImageDownloader.kt:264-266). */
export const downloadCallbacksRun = () => {
	if (![...SPANS].some(span => waiting[span] === 'posted')) return;
	deliverTo('s1');
	deliverTo('s2');
	deliverTo('s3');
};

/** @fair The decode callback runs on main: showDrawable(animated), then only while tv hosts the span followHostAttachState and start when attached (ImageSpan.kt:256-264). */
export const decodeFinishes = (span: Span) => {
	if (!decodePending[span]) return;
	decodePending[span] = false;
	source[span] = 'animated';
	if (!hosted(span)) return;
	listener[span] = true;
	if (tvAttached) running[span] = true;
};

const onDetached = (span: Span) => {
	if (!listener[span]) return;
	running[span] = false;
	if (!hosted(span)) listener[span] = false;
};

const onAttached = (span: Span) => {
	if (!listener[span]) return;
	if (hosted(span)) {
		if (source[span] === 'animated') running[span] = true;
	} else {
		listener[span] = false;
	}
};

/** tv leaves the window (row scrolled out and clipped, screen covered): hostAttachListener.onViewDetachedFromWindow (ImageSpan.kt:157-160). */
export const tvDetached = () => {
	if (!tvAttached) return;
	tvAttached = false;
	onDetached('s1');
	onDetached('s2');
	onDetached('s3');
};

/** tv re-enters the window: hostAttachListener.onViewAttachedToWindow (ImageSpan.kt:149-155). */
export const tvAttachedAgain = () => {
	if (tvAttached) return;
	tvAttached = true;
	onAttached('s1');
	onAttached('s2');
	onAttached('s3');
};

/** The drawable calls invalidateSelf (software-canvas frame, or start()): animationCallback.invalidateDrawable (ImageSpan.kt:121-129). */
export const frameInvalidates = (span: Span) => {
	if (!running[span]) return;
	if (!registered[span] || !hosted(span)) {
		running[span] = false;
		listener[span] = false;
	}
};

/** Other images fill the 40 MB originalCache LRU and evict this entry, still and bytes together, at any time (ImageCache.kt:13,18-24). */
export const originalEvicted = () => {
	if (!originalCached) return;
	originalCached = false;
	cachedEntryHasBytes = false;
};

/** A span nothing references any more is garbage collected; its id can stand for a new span. */
export const spanCollected = (span: Span) => {
	if (phase[span] !== 'applied' || hosted(span)) return;
	if (listener[span] || decodePending[span] || waiting[span] !== 'no' || running[span]) return;
	phase[span] = 'free';
	source[span] = 'none';
	registered[span] = false;
	decodeRequested[span] = false;
	pendingBytes[span] = false;
};

/** @leadsTo notFrozenOnScreen An animated emoji whose text view is in the window eventually animates (API 28+, where it can decode). */
export const frozenOnScreen = (span: Span) =>
	API_LEVEL >= 28 && tvAttached && hosted(span) && source[span] !== 'none' && !running[span];
const notFrozenOnScreen = (span: Span) => !frozenOnScreen(span);

/** No animation runs while its text view is out of the window. */
export const noAnimationOnDetachedView = () => tvAttached || [...SPANS].every(span => !running[span]);

/** A span's attach listener stays registered only while tv still hosts that span. */
export const listenerOnlyWhileHosted = () => [...SPANS].every(span => !listener[span] || hosted(span));

/** @always The next attach or detach of tv releases every listener of a span it no longer hosts. */
export const staleListenerReleasedOnNextAttachEvent = (before: { tvAttached: boolean }) =>
	before.tvAttached === tvAttached || [...SPANS].every(span => !listener[span] || hosted(span));

/** Animated bytes are cached, or held by a span, only on API levels that can decode them (28+). */
export const animatedBytesCachedOnlyWhenDecodable = () =>
	API_LEVEL >= 28 || (!cachedEntryHasBytes && [...SPANS].every(span => !pendingBytes[span]));
