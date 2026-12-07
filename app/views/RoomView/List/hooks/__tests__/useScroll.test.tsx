import { act, renderHook, waitFor } from '@testing-library/react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type TListRef, type TMessagesIdsRef } from '~/views/RoomView/definitions';
import { useScroll } from '../useScroll';

type Row = { id: string };

const makeListRef = () => {
	const scrollToIndex = jest.fn();
	const scrollToEnd = jest.fn();
	const listRef = { current: { scrollToIndex, scrollToEnd } } as unknown as TListRef;
	return { listRef, scrollToIndex, scrollToEnd };
};

const makeMessagesIdsRef = (ids: string[]): TMessagesIdsRef => ({ current: ids });

const renderUseScroll = (
	initialRows: Row[],
	setHighTs = jest.fn(),
	fetchMessages = jest.fn(() => Promise.resolve()),
	initialHighTs: number | null = null,
	tmid?: string
) => {
	const { listRef, scrollToIndex, scrollToEnd } = makeListRef();
	const idsRef = makeMessagesIdsRef(initialRows.map(r => r.id));

	const utils = renderHook(
		({ rows, highTs = null }: { rows: Row[]; highTs?: number | null }) => {
			idsRef.current = rows.map(r => r.id);
			return useScroll({
				listRef,
				messages: rows as unknown as TAnyMessageModel[],
				messagesIds: idsRef,
				highTs,
				setHighTs,
				fetchMessages,
				tmid
			});
		},
		{ initialProps: { rows: initialRows, highTs: initialHighTs } }
	);

	return { ...utils, listRef, scrollToIndex, scrollToEnd, idsRef, setHighTs, fetchMessages };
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

	it('sets the anchor, then scrolls exactly once to the target after it re-observes', async () => {
		const setHighTs = jest.fn();
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], setHighTs);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', 1500).then(() => {
				jumpResolved = true;
			});
		});

		expect(setHighTs).toHaveBeenCalledWith(1500);
		expect(scrollToIndex).not.toHaveBeenCalled();

		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		act(() => {
			rerender({ rows: [{ id: 'newest' }, { id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		act(() => {
			jest.advanceTimersByTime(10000);
		});

		expect(scrollToIndex).toHaveBeenCalledTimes(1);
		expect(scrollToIndex).toHaveBeenCalledWith({ index: 1, viewPosition: 0.5, animated: false });
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('scrolls to the oldest-first list index of a newest-first target', () => {
		const { result, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }]);

		act(() => {
			result.current.jumpToMessage('live-2', null);
		});

		expect(scrollToIndex).toHaveBeenCalledWith({ index: 0, viewPosition: 0.5, animated: false });
	});

	it('scrolls an anchored target that re-observes to its oldest-first list index', () => {
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }]);

		act(() => {
			result.current.jumpToMessage('target', 1500);
		});
		act(() => {
			rerender({ rows: [{ id: 'newest' }, { id: 'target' }, { id: 'older-1' }, { id: 'older-2' }] });
		});

		expect(scrollToIndex).toHaveBeenCalledTimes(1);
		expect(scrollToIndex).toHaveBeenCalledWith({ index: 2, viewPosition: 0.5, animated: false });
	});

	it('abandons a jump still waiting for its target once the user jumps to the bottom', async () => {
		const setHighTs = jest.fn();
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], setHighTs, fetchMessages);

		let jumpPromise: Promise<void> = Promise.resolve();
		act(() => {
			jumpPromise = result.current.jumpToMessage('target', 1500);
		});
		act(() => {
			result.current.jumpToBottom();
		});
		await expect(jumpPromise).resolves.toBeUndefined();
		expect(setHighTs).toHaveBeenLastCalledWith(null);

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
		expect(scrollToIndex).not.toHaveBeenCalled();
	});

	it('ignores the target arriving after cancelJumpToMessage abandoned the jump', async () => {
		const setHighTs = jest.fn();
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], setHighTs);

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

		expect(scrollToIndex).not.toHaveBeenCalled();
		expect(setHighTs).toHaveBeenLastCalledWith(null);
	});

	it('cancelJumpToMessage leaves a jump that already scrolled alone', () => {
		const setHighTs = jest.fn();
		const { result } = renderUseScroll([{ id: 'a' }, { id: 'target' }, { id: 'c' }], setHighTs);

		act(() => {
			result.current.jumpToMessage('target', null);
		});
		act(() => {
			result.current.cancelJumpToMessage();
		});

		expect(setHighTs).not.toHaveBeenCalled();
		expect(result.current.highlightedMessageId).toBe('target');
	});

	it('grows the window (bounded) for a deep anchored target, then scrolls once it appears', () => {
		const setHighTs = jest.fn();
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], setHighTs, fetchMessages);

		act(() => {
			result.current.jumpToMessage('target', 1500);
		});
		expect(setHighTs).toHaveBeenCalledWith(1500);

		act(() => {
			rerender({ rows: [{ id: 'p1-a' }, { id: 'p1-b' }] });
		});
		expect(fetchMessages).toHaveBeenCalledTimes(1);
		expect(scrollToIndex).not.toHaveBeenCalled();

		act(() => {
			rerender({ rows: [{ id: 'p2-a' }, { id: 'p2-b' }, { id: 'p2-c' }] });
		});
		expect(fetchMessages).toHaveBeenCalledTimes(2);
		expect(scrollToIndex).not.toHaveBeenCalled();

		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'target' }, { id: 'newer' }] });
		});
		expect(scrollToIndex).toHaveBeenCalledTimes(1);
		expect(scrollToIndex).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
		expect(fetchMessages).toHaveBeenCalledTimes(2);
	});

	it('refreshes the safety window on each productive growth so a slow deep target is not aborted mid-load', async () => {
		const setHighTs = jest.fn();
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }], setHighTs, fetchMessages);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('deep', 1500).then(() => {
				jumpResolved = true;
			});
		});
		expect(setHighTs).toHaveBeenCalledWith(1500);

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

		setHighTs.mockClear();
		act(() => {
			rerender({ rows: [{ id: 'older' }, { id: 'deep' }, { id: 'newer' }] });
		});
		expect(scrollToIndex).toHaveBeenCalledTimes(1);
		expect(scrollToIndex).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
		expect(setHighTs).not.toHaveBeenCalledWith(null);
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('caps anchored window growth so a never-materialising target stops growing and the safety net aborts', async () => {
		const setHighTs = jest.fn();
		const fetchMessages = jest.fn(() => Promise.resolve());
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }], setHighTs, fetchMessages);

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
		expect(scrollToIndex).not.toHaveBeenCalled();

		setHighTs.mockClear();
		act(() => {
			jest.advanceTimersByTime(5000);
		});
		await waitFor(() => expect(jumpResolved).toBe(true));
		expect(setHighTs).toHaveBeenCalledWith(null);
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
		const setHighTs = jest.fn();
		const { result, scrollToIndex, scrollToEnd } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], setHighTs);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('ghost', 1500).then(() => {
				jumpResolved = true;
			});
		});
		expect(setHighTs).toHaveBeenCalledWith(1500);
		setHighTs.mockClear();

		act(() => {
			jest.advanceTimersByTime(5000);
		});

		await waitFor(() => expect(jumpResolved).toBe(true));
		expect(setHighTs).toHaveBeenCalledTimes(1);
		expect(setHighTs).toHaveBeenCalledWith(null);
		expect(scrollToIndex).not.toHaveBeenCalled();
		expect(scrollToEnd).not.toHaveBeenCalled();
	});

	it('aborts a non-anchored jump whose target never appears without touching the anchor', async () => {
		const setHighTs = jest.fn();
		const { result, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], setHighTs);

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
		expect(setHighTs).not.toHaveBeenCalled();
		expect(scrollToIndex).not.toHaveBeenCalled();
	});

	it('jump-to-bottom from an anchored window releases the anchor without scrolling', () => {
		const setHighTs = jest.fn();
		const { result, scrollToIndex, scrollToEnd } = renderUseScroll(
			[{ id: 'anchored-1' }, { id: 'anchored-2' }],
			setHighTs,
			undefined,
			1500
		);

		act(() => {
			result.current.jumpToBottom();
		});

		expect(setHighTs).toHaveBeenCalledTimes(1);
		expect(setHighTs).toHaveBeenCalledWith(null);
		expect(scrollToEnd).not.toHaveBeenCalled();
		expect(scrollToIndex).not.toHaveBeenCalled();
	});

	it('jump-to-bottom in a live window scrolls to the end without re-anchoring', () => {
		const setHighTs = jest.fn();
		const { result, scrollToEnd } = renderUseScroll([{ id: 'a' }, { id: 'b' }], setHighTs, undefined, null);

		act(() => {
			result.current.jumpToBottom();
		});

		expect(setHighTs).not.toHaveBeenCalled();
		expect(scrollToEnd).toHaveBeenCalledTimes(1);
		expect(scrollToEnd).toHaveBeenCalledWith({ animated: true });
	});

	it('a newer jump supersedes a pending one: the earlier resolves and its target is never scrolled to', async () => {
		const { result, rerender, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }]);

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

		expect(scrollToIndex).toHaveBeenCalledTimes(1);
		expect(scrollToIndex).toHaveBeenCalledWith(expect.objectContaining({ index: 0 }));
		expect(result.current.highlightedMessageId).toBe('target-b');
	});

	it('performs a single synchronous scroll for a non-anchored target already present', async () => {
		const setHighTs = jest.fn();
		const { result, scrollToIndex } = renderUseScroll([{ id: 'a' }, { id: 'target' }, { id: 'c' }, { id: 'd' }], setHighTs);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', null).then(() => {
				jumpResolved = true;
			});
		});

		expect(setHighTs).not.toHaveBeenCalled();
		expect(scrollToIndex).toHaveBeenCalledTimes(1);
		expect(scrollToIndex).toHaveBeenCalledWith({ index: 2, viewPosition: 0.5, animated: false });
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('scrolls straight to a target inside the anchored window it is already in, keeping the anchor', async () => {
		const setHighTs = jest.fn();
		const { result, scrollToIndex } = renderUseScroll([{ id: 'a' }, { id: 'target' }, { id: 'c' }], setHighTs, undefined, 1500);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', 1500).then(() => {
				jumpResolved = true;
			});
		});

		expect(setHighTs).not.toHaveBeenCalled();
		expect(scrollToIndex).toHaveBeenCalledWith({ index: 1, viewPosition: 0.5, animated: false });
		await waitFor(() => expect(jumpResolved).toBe(true));
	});

	it('cancelJumpToMessage is a safe no-op when no jump is pending', () => {
		const setHighTs = jest.fn();
		const { result, scrollToIndex } = renderUseScroll([{ id: 'a' }, { id: 'b' }], setHighTs);

		act(() => {
			result.current.cancelJumpToMessage();
		});

		expect(scrollToIndex).not.toHaveBeenCalled();
		expect(setHighTs).not.toHaveBeenCalled();
	});

	it('cancelJumpToMessage aborts a pending unscrolled jump: releases the anchor, resolves, and disarms the safety timer', async () => {
		const setHighTs = jest.fn();
		const { result, scrollToIndex } = renderUseScroll([{ id: 'live-1' }, { id: 'live-2' }], setHighTs);

		let jumpResolved = false;
		act(() => {
			result.current.jumpToMessage('target', 1500).then(() => {
				jumpResolved = true;
			});
		});
		expect(setHighTs).toHaveBeenCalledWith(1500);
		setHighTs.mockClear();

		act(() => {
			result.current.cancelJumpToMessage();
		});

		await waitFor(() => expect(jumpResolved).toBe(true));
		expect(setHighTs).toHaveBeenCalledWith(null);
		expect(scrollToIndex).not.toHaveBeenCalled();

		setHighTs.mockClear();
		act(() => {
			jest.advanceTimersByTime(5000);
		});
		expect(setHighTs).not.toHaveBeenCalled();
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
