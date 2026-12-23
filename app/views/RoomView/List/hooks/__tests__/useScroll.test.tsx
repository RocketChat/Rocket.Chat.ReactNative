import { act, renderHook, waitFor } from '@testing-library/react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type TListRef } from '~/views/RoomView/definitions';
import { RoomTopInsetContext } from '~/views/RoomView/stores/RoomTopInsetContext';
import { useScroll } from '../useScroll';

let mockComposerCoveredHeight = 0;
jest.mock('~/containers/MessageComposer/hooks/useComposerCoveredHeight', () => ({
	useComposerCoveredHeight: () => mockComposerCoveredHeight
}));

type Row = { id: string };

const makeListRef = () => {
	const scrollToKey = jest.fn(() => Promise.resolve());
	const scrollToEnd = jest.fn();
	const getState = jest.fn(() => ({ endBuffered: 1 }));
	const listRef = { current: { scrollToKey, scrollToEnd, getState } } as unknown as TListRef;
	return { listRef, scrollToKey, scrollToEnd };
};

const renderUseScroll = (
	initialRows: Row[],
	reseedWindowAt = jest.fn(() => true),
	fetchMessages = jest.fn(() => Promise.resolve()),
	initialHighTs: number | null = null,
	tmid?: string
) => {
	const { listRef, scrollToKey, scrollToEnd } = makeListRef();

	const utils = renderHook(
		({ rows, highTs = null }: { rows: Row[]; highTs?: number | null }) => {
			return useScroll({
				listRef,
				messages: rows as unknown as TAnyMessageModel[],
				highTs,
				reseedWindowAt,
				fetchMessages,
				tmid
			});
		},
		{ initialProps: { rows: initialRows, highTs: initialHighTs } }
	);

	return { ...utils, listRef, scrollToKey, scrollToEnd, reseedWindowAt, fetchMessages };
};

describe('useScroll', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		act(() => {
			jest.runOnlyPendingTimers();
		});
		jest.useRealTimers();
	});

	it.each([
		{ coveredHeight: 0, viewOffset: 58.5 },
		{ coveredHeight: 217, viewOffset: -50 }
	])(
		'centers a cached target between the header and a composer covering $coveredHeight',
		async ({ coveredHeight, viewOffset }) => {
			mockComposerCoveredHeight = coveredHeight;
			const { listRef, scrollToKey } = makeListRef();
			const { result } = renderHook(
				() =>
					useScroll({
						listRef,
						messages: [{ id: 'target' }] as TAnyMessageModel[],
						highTs: null,
						reseedWindowAt: jest.fn(),
						fetchMessages: jest.fn()
					}),
				{ wrapper: ({ children }) => <RoomTopInsetContext.Provider value={117}>{children}</RoomTopInsetContext.Provider> }
			);
			await act(async () => {
				await result.current.jumpToMessage('target');
			});
			expect(scrollToKey).toHaveBeenCalledWith({ key: 'target', animated: false, viewPosition: 0.5, viewOffset });
			mockComposerCoveredHeight = 0;
		}
	);

	it('reports a jump scroll in flight until the list finishes it', async () => {
		const { result, scrollToKey } = renderUseScroll([{ id: 'live-1' }, { id: 'target' }]);
		let finishScroll = () => {};
		scrollToKey.mockReturnValue(
			new Promise<void>(resolve => {
				finishScroll = resolve;
			})
		);

		expect(result.current.isJumpScrolling()).toBe(false);
		act(() => {
			result.current.jumpToMessage('target');
		});
		expect(result.current.isJumpScrolling()).toBe(true);

		await act(async () => {
			finishScroll();
		});

		expect(result.current.isJumpScrolling()).toBe(false);
	});

	it('sets the anchor, then scrolls exactly once to the target after it re-observes', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, rerender, scrollToKey } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], reseedWindowAt);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', 1500).then(() => {
				jumpResolved = true;
			});
		});

		expect(reseedWindowAt).toHaveBeenCalledWith(1500, 'target');
		expect(scrollToKey).not.toHaveBeenCalled();

		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		act(() => {
			rerender({ rows: [{ id: 'newest' }, { id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		act(() => {
			jest.advanceTimersByTime(10000);
		});

		expect(scrollToKey).toHaveBeenCalledTimes(1);
		expect(scrollToKey).toHaveBeenCalledWith({ key: 'target', viewPosition: 0.5, viewOffset: 0, animated: false });
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('abandons a jump still waiting for its target once the user jumps to the bottom', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToKey } = renderUseScroll(
			[{ id: 'live-1' }, { id: 'live-2' }],
			reseedWindowAt,
			fetchMessages
		);

		let jumpPromise: Promise<void> = Promise.resolve();
		act(() => {
			jumpPromise = result.current.jumpToMessage('target', 1500);
		});
		act(() => {
			result.current.jumpToBottom();
		});
		await expect(jumpPromise).resolves.toBeUndefined();
		expect(reseedWindowAt).toHaveBeenLastCalledWith(null);

		act(() => {
			rerender({ rows: [{ id: 'live-1' }, { id: 'live-2' }, { id: 'live-3' }] });
		});
		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		act(() => {
			jest.advanceTimersByTime(10000);
		});
		expect(fetchMessages).not.toHaveBeenCalled();
		expect(scrollToKey).not.toHaveBeenCalled();
	});

	it('ignores the target arriving after cancelJumpToMessage abandoned the jump', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, rerender, scrollToKey } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], reseedWindowAt);

		let jumpPromise: Promise<void> = Promise.resolve();
		act(() => {
			jumpPromise = result.current.jumpToMessage('target', 1500);
		});
		act(() => {
			result.current.cancelJumpToMessage();
		});
		await jumpPromise;
		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});

		expect(scrollToKey).not.toHaveBeenCalled();
		expect(reseedWindowAt).toHaveBeenLastCalledWith(null);
	});

	it('cancelJumpToMessage after a completed jump keeps the anchor and the highlight', () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result } = renderUseScroll([{ id: 'a' }, { id: 'target' }, { id: 'c' }], reseedWindowAt);

		act(() => {
			result.current.jumpToMessage('target', null);
		});
		act(() => {
			result.current.cancelJumpToMessage();
		});

		expect(reseedWindowAt).not.toHaveBeenCalled();
		expect(result.current.highlightedMessageId).toBe('target');
	});

	it('grows the window (bounded) for a deep anchored target, then scrolls once it appears', () => {
		const reseedWindowAt = jest.fn(() => true);
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToKey } = renderUseScroll(
			[{ id: 'live-1' }, { id: 'live-2' }],
			reseedWindowAt,
			fetchMessages
		);

		act(() => {
			result.current.jumpToMessage('target', 1500);
		});
		expect(reseedWindowAt).toHaveBeenCalledWith(1500, 'target');

		act(() => {
			rerender({ rows: [{ id: 'p1-a' }, { id: 'p1-b' }] });
		});
		expect(fetchMessages).toHaveBeenCalledTimes(1);
		expect(scrollToKey).not.toHaveBeenCalled();

		act(() => {
			rerender({ rows: [{ id: 'p2-a' }, { id: 'p2-b' }, { id: 'p2-c' }] });
		});
		expect(fetchMessages).toHaveBeenCalledTimes(2);
		expect(scrollToKey).not.toHaveBeenCalled();

		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		expect(scrollToKey).toHaveBeenCalledTimes(1);
		expect(scrollToKey).toHaveBeenCalledWith(expect.objectContaining({ key: 'target' }));
		expect(fetchMessages).toHaveBeenCalledTimes(2);
	});

	it('refreshes the safety window on each productive growth so a slow deep target is not aborted mid-load', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToKey } = renderUseScroll([{ id: 'live-1' }], reseedWindowAt, fetchMessages);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('deep', 1500).then(() => {
				jumpResolved = true;
			});
		});
		expect(reseedWindowAt).toHaveBeenCalledWith(1500, 'deep');

		const growthPages = [[{ id: 'p1-a' }], [{ id: 'p2-a' }, { id: 'p2-b' }], [{ id: 'p3-a' }, { id: 'p3-b' }]];
		for (const [growthIndex, rows] of growthPages.entries()) {
			act(() => {
				jest.advanceTimersByTime(4000);
			});
			expect(jumpResolved).toBe(false);
			act(() => {
				rerender({ rows });
			});
			expect(fetchMessages).toHaveBeenCalledTimes(growthIndex + 1);
		}

		reseedWindowAt.mockClear();
		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'deep' }, { id: 'newer' }] });
		});
		expect(scrollToKey).toHaveBeenCalledTimes(1);
		expect(scrollToKey).toHaveBeenCalledWith(expect.objectContaining({ key: 'deep' }));
		expect(reseedWindowAt).not.toHaveBeenCalledWith(null);
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('caps anchored window growth so a never-materialising target stops growing and the safety net aborts', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToKey } = renderUseScroll([{ id: 'live-1' }], reseedWindowAt, fetchMessages);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('ghost', 1500).then(() => {
				jumpResolved = true;
			});
		});

		for (let i = 0; i < 8; i++) {
			act(() => {
				rerender({ rows: [{ id: `pass-${i}` }] });
			});
		}
		expect(fetchMessages).toHaveBeenCalledTimes(5);
		expect(scrollToKey).not.toHaveBeenCalled();

		reseedWindowAt.mockClear();
		act(() => {
			jest.advanceTimersByTime(5000);
		});
		await waitFor(() => expect(jumpResolved).toBe(true));
		expect(reseedWindowAt).toHaveBeenCalledWith(null);
	});

	it('does not grow the window for a non-anchored target that is not yet present', () => {
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], jest.fn(), fetchMessages);

		act(() => {
			result.current.jumpToMessage('target', null);
		});
		act(() => {
			rerender({ rows: [{ id: 'live-1' }, { id: 'live-2' }, { id: 'live-3' }] });
		});

		expect(fetchMessages).not.toHaveBeenCalled();
	});

	it('starts growing the window as soon as a thread jump targets a message outside it', () => {
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result } = renderUseScroll([{ id: 'tm-1' }, { id: 'tm-2' }], jest.fn(), fetchMessages, null, 'THREAD_ID');

		act(() => {
			result.current.jumpToMessage('target', null);
		});

		expect(fetchMessages).toHaveBeenCalledTimes(1);
	});

	it('aborts an anchored jump whose target never re-observes and releases the anchor', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, scrollToKey, scrollToEnd } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], reseedWindowAt);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('ghost', 1500).then(() => {
				jumpResolved = true;
			});
		});
		expect(reseedWindowAt).toHaveBeenCalledWith(1500, 'ghost');
		reseedWindowAt.mockClear();

		act(() => {
			jest.advanceTimersByTime(5000);
		});

		await waitFor(() => expect(jumpResolved).toBe(true));
		expect(reseedWindowAt).toHaveBeenCalledTimes(1);
		expect(reseedWindowAt).toHaveBeenCalledWith(null);
		expect(scrollToKey).not.toHaveBeenCalled();
		expect(scrollToEnd).not.toHaveBeenCalled();
	});

	it('aborts a non-anchored jump whose target never appears without touching the anchor', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, scrollToKey } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], reseedWindowAt);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('ghost', null).then(() => {
				jumpResolved = true;
			});
		});
		act(() => {
			jest.advanceTimersByTime(5000);
		});

		await waitFor(() => expect(jumpResolved).toBe(true));
		expect(reseedWindowAt).not.toHaveBeenCalled();
		expect(scrollToKey).not.toHaveBeenCalled();
	});

	it('jump-to-bottom from an anchored window releases the anchor without scrolling', () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, scrollToKey, scrollToEnd } = renderUseScroll(
			[{ id: 'anchored-1' }, { id: 'anchored-2' }],
			reseedWindowAt,
			undefined,
			1500
		);

		act(() => {
			result.current.jumpToBottom();
		});

		expect(reseedWindowAt).toHaveBeenCalledTimes(1);
		expect(reseedWindowAt).toHaveBeenCalledWith(null);
		expect(scrollToEnd).not.toHaveBeenCalled();
		expect(scrollToKey).not.toHaveBeenCalled();
	});

	it('jump-to-bottom in a live window scrolls to the end without re-anchoring', () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, scrollToEnd } = renderUseScroll([{ id: 'a' }, { id: 'b' }], reseedWindowAt, undefined, null);

		act(() => {
			result.current.jumpToBottom();
		});

		expect(reseedWindowAt).not.toHaveBeenCalled();
		expect(scrollToEnd).toHaveBeenCalledTimes(1);
		expect(scrollToEnd).toHaveBeenCalledWith({ animated: true });
	});

	it('jumps directly to the live tail on iOS when the last message is outside the rendered range', () => {
		const { result, scrollToEnd } = renderUseScroll([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
		act(() => result.current.jumpToBottom());
		expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
	});

	it('a newer jump supersedes a pending one: the earlier resolves and its target is never scrolled to', async () => {
		const { result, rerender, scrollToKey } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }]);

		let firstJumpPromise: Promise<void> = Promise.resolve();
		act(() => {
			firstJumpPromise = result.current.jumpToMessage('target-a', 1500);
		});
		act(() => {
			result.current.jumpToMessage('target-b', 2500);
		});
		await expect(firstJumpPromise).resolves.toBeUndefined();

		act(() => {
			rerender({ rows: [{ id: 'target-a' }, { id: 'x' }, { id: 'target-b' }] });
		});

		expect(scrollToKey).toHaveBeenCalledTimes(1);
		expect(scrollToKey).toHaveBeenCalledWith(expect.objectContaining({ key: 'target-b' }));
		expect(result.current.highlightedMessageId).toBe('target-b');
	});

	it('settles a pending jump without scrolling when the room unmounts', async () => {
		const { result, scrollToKey, unmount } = renderUseScroll([]);
		const onComplete = jest.fn();
		result.current.jumpToMessage('target', null).then(onComplete);

		unmount();
		await Promise.resolve();

		expect(onComplete).toHaveBeenCalledTimes(1);
		expect(scrollToKey).not.toHaveBeenCalled();
		expect(jest.getTimerCount()).toBe(0);
	});

	it('waits for anchored rows before growing the window', () => {
		const rows = [{ id: 'latest' }];
		const { result, rerender, fetchMessages, scrollToKey } = renderUseScroll(rows);
		act(() => {
			result.current.jumpToMessage('target', 1500);
		});
		rerender({ rows, highTs: 1500 });
		expect(fetchMessages).not.toHaveBeenCalled();
		rerender({ rows: [{ id: 'older' }], highTs: 1500 });
		expect(fetchMessages).toHaveBeenCalledTimes(1);
		rerender({ rows: [{ id: 'older' }, { id: 'target' }], highTs: 1500 });
		expect(scrollToKey).toHaveBeenCalledTimes(1);
	});

	it('performs a single synchronous scroll for a non-anchored target already present', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, scrollToKey } = renderUseScroll([{ id: 'a' }, { id: 'target' }, { id: 'c' }, { id: 'd' }], reseedWindowAt);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', null).then(() => {
				jumpResolved = true;
			});
		});

		expect(reseedWindowAt).not.toHaveBeenCalled();
		expect(scrollToKey).toHaveBeenCalledTimes(1);
		expect(scrollToKey).toHaveBeenCalledWith({ key: 'target', viewPosition: 0.5, viewOffset: 0, animated: false });
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('scrolls straight to a target inside the anchored window it is already in, keeping the anchor', async () => {
		const reseedWindowAt = jest.fn(() => false);
		const { result, scrollToKey } = renderUseScroll(
			[{ id: 'a' }, { id: 'target' }, { id: 'c' }],
			reseedWindowAt,
			undefined,
			1500
		);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', 1500).then(() => {
				jumpResolved = true;
			});
		});

		expect(scrollToKey).toHaveBeenCalledWith({ key: 'target', viewPosition: 0.5, viewOffset: 0, animated: false });
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('cancelJumpToMessage is a safe no-op when no jump is pending', () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, scrollToKey } = renderUseScroll([{ id: 'a' }, { id: 'b' }], reseedWindowAt);

		act(() => {
			result.current.cancelJumpToMessage();
		});

		expect(scrollToKey).not.toHaveBeenCalled();
		expect(reseedWindowAt).not.toHaveBeenCalled();
	});

	it('cancelJumpToMessage aborts a pending unscrolled jump: releases the anchor, resolves, and disarms the safety timer', async () => {
		const reseedWindowAt = jest.fn(() => true);
		const { result, scrollToKey } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], reseedWindowAt);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', 1500).then(() => {
				jumpResolved = true;
			});
		});
		expect(reseedWindowAt).toHaveBeenCalledWith(1500, 'target');
		reseedWindowAt.mockClear();

		act(() => {
			result.current.cancelJumpToMessage();
		});

		await waitFor(() => expect(jumpResolved).toBe(true));
		expect(reseedWindowAt).toHaveBeenCalledWith(null);
		expect(scrollToKey).not.toHaveBeenCalled();

		reseedWindowAt.mockClear();
		act(() => {
			jest.advanceTimersByTime(5000);
		});
		expect(reseedWindowAt).not.toHaveBeenCalled();
	});

	it('highlights the target on jump completion and clears the highlight after 5 seconds', () => {
		const { result, rerender } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }]);

		act(() => {
			result.current.jumpToMessage('target', 1500);
		});
		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		expect(result.current.highlightedMessageId).toBe('target');

		act(() => {
			jest.advanceTimersByTime(4999);
		});
		expect(result.current.highlightedMessageId).toBe('target');

		act(() => {
			jest.advanceTimersByTime(1);
		});
		expect(result.current.highlightedMessageId).toBeNull();
	});
});
