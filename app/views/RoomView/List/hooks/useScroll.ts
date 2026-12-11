import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { type IListContainerRef, type TListRef } from '~/views/RoomView/definitions';
import { type TAnyMessageModel } from '~/definitions/IMessage';

// Abort a jump whose target never re-observes within this window: release the anchor, drop to the Live
// Tail, resolve the jump. Does not cancel an in-flight scroll — completion is reactive on re-observe.
const JUMP_SAFETY_TIMEOUT = 5000;
const HIGHLIGHT_TIMEOUT = 5000;

const MAX_JUMP_GROWTH_RETRIES = 5;

const JUMP_SCROLL_POSITION = {
	viewPosition: 0.5,
	animated: false
} as const;

// A Jump to Message in flight: re-anchor the window, wait for the target to re-emit, scroll once.
interface IPendingJump {
	messageId: string;
	anchored: boolean; // set an Anchored Window bound? the abort path releases it
	resolve: () => void;
	safety: ReturnType<typeof setTimeout> | null;
}

export const useScroll = ({
	listRef,
	messages,
	highTs,
	reseedWindowAt,
	fetchMessages,
	tmid
}: {
	listRef: TListRef;
	messages: TAnyMessageModel[];
	highTs: number | null;
	reseedWindowAt: (next: number | null) => boolean;
	fetchMessages: () => Promise<void>;
	tmid?: string;
}) => {
	const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
	const highlightTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
	const pendingJump = useRef<IPendingJump | null>(null);
	const jumpGrowthRetries = useRef(0);
	const jumpScroll = useRef<Promise<void> | null>(null);

	useEffect(
		() => () => {
			if (highlightTimeout.current) {
				clearTimeout(highlightTimeout.current);
			}
			if (pendingJump.current?.safety) {
				clearTimeout(pendingJump.current.safety);
			}
		},
		[]
	);

	const jumpToBottom = () => {
		cancelJumpToMessage();
		if (highTs != null) {
			reseedWindowAt(null);
			return;
		}
		listRef.current?.scrollToEnd({ animated: true });
	};

	const setHighlightTimeout = () => {
		if (highlightTimeout.current) {
			clearTimeout(highlightTimeout.current);
		}
		highlightTimeout.current = setTimeout(() => {
			setHighlightedMessageId(null);
		}, HIGHLIGHT_TIMEOUT);
	};

	// Finish a jump: highlight the target, resolve. The Anchored Window stays put.
	const completeJump = (jump: IPendingJump) => {
		if (jump.safety) {
			clearTimeout(jump.safety);
		}
		pendingJump.current = null;
		setHighlightedMessageId(jump.messageId);
		setHighlightTimeout();
		jump.resolve();
	};

	// Abort a jump that never resolved (target deleted / filtered / never re-observed): release any
	// Anchored Window and resolve so the caller is never stuck.
	const abortJump = (jump: IPendingJump) => {
		if (jump.safety) {
			clearTimeout(jump.safety);
		}
		pendingJump.current = null;
		if (jump.anchored) {
			reseedWindowAt(null);
		}
		jump.resolve();
	};

	// Arm/refresh the abort safety net. Refreshed on each productive growth so a deep, still-loading
	// target is not aborted mid-load; MAX_JUMP_GROWTH_RETRIES still guarantees termination.
	const armJumpSafety = (jump: IPendingJump) => {
		if (jump.safety) {
			clearTimeout(jump.safety);
		}
		jump.safety = setTimeout(() => {
			if (pendingJump.current === jump) {
				abortJump(jump);
			}
		}, JUMP_SAFETY_TIMEOUT);
	};

	const scrollToJumpTarget = (messageId: string) => {
		const scroll = listRef.current?.scrollToKey({ key: messageId, ...JUMP_SCROLL_POSITION }) ?? null;
		jumpScroll.current = scroll;
		const clearIfLatest = () => {
			if (jumpScroll.current === scroll) {
				jumpScroll.current = null;
			}
		};
		scroll?.then(clearIfLatest, clearIfLatest);
	};

	const isJumpScrolling = () => jumpScroll.current != null;

	// On every re-observe, check whether the pending target has appeared; the first time it has, scroll
	// once and complete.
	const onReObserve = () => {
		const jump = pendingJump.current;
		if (!jump) {
			return;
		}
		if (!messages.some(message => message.id === jump.messageId)) {
			const growsWindowTowardTarget = jump.anchored || !!tmid;
			if (growsWindowTowardTarget && jumpGrowthRetries.current < MAX_JUMP_GROWTH_RETRIES) {
				jumpGrowthRetries.current += 1;
				armJumpSafety(jump); // productive growth → grant the next growth step its own arrival window
				// A grow failure leaves the jump pending; the safety net aborts it, so swallow here.
				fetchMessages().catch(() => {});
			}
			return;
		}
		scrollToJumpTarget(jump.messageId);
		completeJump(jump);
	};

	// Latest-closure ref so the trigger effect can key on messages alone (one run per re-observe) with
	// honest deps: fetchMessages re-keys on highTs, so listing the handler would also fire this mid-jump.
	const onReObserveRef = useRef(onReObserve);
	// Refreshed in a layout effect declared first — layout effects run in declaration order, so the
	// trigger below always reads this commit's closure.
	useLayoutEffect(() => {
		onReObserveRef.current = onReObserve;
	});
	useLayoutEffect(() => {
		onReObserveRef.current();
	}, [messages]);

	const jumpToMessage: IListContainerRef['jumpToMessage'] = (messageId, highTsMs) =>
		new Promise<void>(resolve => {
			// Cancel any previous in-flight jump before starting a new one.
			if (pendingJump.current) {
				const previous = pendingJump.current;
				pendingJump.current = null;
				if (previous.safety) {
					clearTimeout(previous.safety);
				}
				previous.resolve();
			}

			jumpGrowthRetries.current = 0;
			const anchored = typeof highTsMs === 'number' && Number.isFinite(highTsMs);
			const jump: IPendingJump = {
				messageId,
				anchored,
				resolve,
				safety: null
			};
			pendingJump.current = jump;

			// Safety net only: fires if the target never re-observes; completeJump clears it on arrival, so
			// it can't interrupt a completed scroll. Refreshed on each productive growth.
			armJumpSafety(jump);

			// Non-contiguous target → set the Anchored Window (re-seeds a QUERY_SIZE window onto the target's Chunk).
			if (!(anchored && reseedWindowAt(highTsMs as number))) {
				onReObserve();
			}
		});

	const cancelJumpToMessage: IListContainerRef['cancelJumpToMessage'] = () => {
		const jump = pendingJump.current;
		if (!jump) {
			return;
		}
		abortJump(jump);
	};

	return {
		jumpToBottom,
		jumpToMessage,
		cancelJumpToMessage,
		highlightedMessageId,
		isJumpScrolling
	};
};
