import { UIKIT_REDRAWS_ON_WINDOW_ENTRY } from './ios-mode';

/*
 * iOS animated custom emoji lifecycle in the patched react-native-enriched-markdown, checked with tla-ts.
 * Paths are under node_modules/react-native-enriched-markdown/ (sync commit in SKILL.md).
 *
 * One message row: an EnrichedMarkdown (GFM, ios/EnrichedMarkdown.mm) with two text views, each holding
 * one inline animated ENRMImageAttachment:
 *   top   = a top-level EnrichedMarkdownInternalText segment
 *   quote = an EnrichedMarkdownInternalText inside an ENRMBlockquoteContainerView segment
 *
 * Generations are not counted: a loop is "live" when it captured the current animationGeneration and
 * "stale" once setLoadedImage bumped it or the attachment was released (weakSelf nil). Both stop at
 * their next frame callback (ENRMImageAttachment.m:283,291-292).
 */

type Host = 'top' | 'quote';
const HOSTS = new Set<Host>(['top', 'quote']);

// The row's text views are in a UIWindow (textView.window != nil, ENRMImageAttachment.m:260).
let rowInWindow = true;
// EnrichedMarkdown _needsWindowAttachRefresh (EnrichedMarkdown.mm:1705-1707).
let needsWindowAttachRefresh = false;
// The text view has a pending display invalidation (setNeedsDisplay / invalidateDisplayForCharacterRange);
// UIKit runs drawRect, and so imageForBounds, only for these.
let needsDisplay: Record<Host, boolean> = { top: true, quote: true };
// imageForBounds ran: displayedContainers holds the container and self.textView resolves (ENRMImageAttachment.m:228-231,554-562).
let containerKnown: Record<Host, boolean> = { top: false, quote: false };
// loadedImage set from an ENRMAnimatedImage original (handleLoadedImage → processAndApplyImage → setLoadedImage).
let loaded: Record<Host, boolean> = { top: false, quote: false };
// ENRMImageAttachment.isAnimating (ENRMImageAttachment.m:57).
let isAnimating: Record<Host, boolean> = { top: false, quote: false };
// CGAnimateImageDataWithBlock loops (dispatched or running) that captured the current generation.
let liveLoops: Record<Host, number> = { top: 0, quote: 0 };
// Loops of an old generation or a released attachment, still to deliver their last frame.
let staleLoops: Record<Host, boolean> = { top: false, quote: false };

const releaseAttachment = (host: Host) => {
	staleLoops[host] = staleLoops[host] || liveLoops[host] > 0;
	liveLoops[host] = 0;
	isAnimating[host] = false;
	loaded[host] = false;
	containerKnown[host] = false;
	needsDisplay[host] = true;
};

/** @fair The image arrives: handleLoadedImage → processAndApplyImage → setLoadedImage → refreshDisplay (ENRMImageAttachment.m:333-364,366-415,246-253,498-528). */
export const imageLoads = (host: Host) => {
	if (loaded[host]) return;
	loaded[host] = true;
	staleLoops[host] = staleLoops[host] || liveLoops[host] > 0;
	liveLoops[host] = 0;
	isAnimating[host] = false;
	if (containerKnown[host]) {
		needsDisplay[host] = true;
	}
};

/** @fair UIKit draws a text view in the window that needs display: imageForBounds → startAnimationIfDisplayed (ENRMImageAttachment.m:224-244,267-287). */
export const draw = (host: Host) => {
	if (!rowInWindow || !needsDisplay[host]) return;
	needsDisplay[host] = false;
	containerKnown[host] = true;
	if (!isAnimating[host] && loaded[host]) {
		isAnimating[host] = true;
		liveLoops[host] = Math.min(liveLoops[host] + 1, 2);
	}
};

/** @fair A live loop delivers a frame: showAnimationFrame (ENRMImageAttachment.m:289-312). */
export const liveLoopFrame = (host: Host) => {
	if (liveLoops[host] === 0) return;
	if (!rowInWindow) {
		liveLoops[host] = liveLoops[host] - 1;
		isAnimating[host] = false;
		return;
	}
	needsDisplay[host] = true;
};

/** @fair A stale loop delivers a frame and stops: generation mismatch or weakSelf nil (ENRMImageAttachment.m:283,291-292). */
export const staleLoopFrame = (host: Host) => {
	if (!staleLoops[host]) return;
	staleLoops[host] = false;
};

/** The row leaves the window (navigation, unmount): EnrichedMarkdown didMoveToWindow with no window (EnrichedMarkdown.mm:1701-1707). */
export const rowLeavesWindow = () => {
	if (!rowInWindow) return;
	rowInWindow = false;
	needsWindowAttachRefresh = true;
};

/**
 * The row re-enters the window: didMoveToWindow refreshes only top-level EnrichedMarkdownInternalText segments
 * (EnrichedMarkdown.mm:1709-1716). UIKit also redraws every text view that re-enters the window, quotes included
 * (seen on an iOS 26 simulator: a quoted animated emoji resumes after scrolling out and back, and after a pushed
 * screen is popped). UIKIT_REDRAWS_ON_WINDOW_ENTRY=false explores the opposite rule.
 */
export const rowEntersWindow = () => {
	if (rowInWindow) return;
	rowInWindow = true;
	if (needsWindowAttachRefresh) {
		needsWindowAttachRefresh = false;
		needsDisplay.top = true;
	}
	if (UIKIT_REDRAWS_ON_WINDOW_ENTRY) {
		needsDisplay.top = true;
		needsDisplay.quote = true;
	}
};

/** Fabric recycles the row's view and reuses it for another message: prepareForRecycle drops every segment (EnrichedMarkdown.mm:1728-1745); the new render builds fresh attachments (ENRMImageAttachment.m:108-112). */
export const recycle = () => {
	if (rowInWindow) return;
	releaseAttachment('top');
	releaseAttachment('quote');
};

/** The message is edited: new attributed text with fresh attachments, set through applyAttributedText (EnrichedMarkdownInternalText.m:88-108). */
export const messageEdited = () => {
	releaseAttachment('top');
	releaseAttachment('quote');
};

/** @leadsTo notFrozenOnScreen An animated emoji whose text view is in the window eventually animates. */
export const frozenOnScreen = (host: Host) => rowInWindow && loaded[host] && liveLoops[host] === 0;
const notFrozenOnScreen = (host: Host) => !frozenOnScreen(host);

/** @leadsTo notAnimatingOffScreen An animated emoji whose text view left the window eventually stops its decode loop. */
export const animatingOffScreen = (host: Host) => !rowInWindow && liveLoops[host] > 0;
const notAnimatingOffScreen = (host: Host) => !animatingOffScreen(host);

/** isAnimating is set exactly while one live loop runs, so a stopped loop can always be restarted. */
export const isAnimatingMatchesOneLiveLoop = () =>
	[...HOSTS].every(host => liveLoops[host] <= 1 && isAnimating[host] === liveLoops[host] > 0);
