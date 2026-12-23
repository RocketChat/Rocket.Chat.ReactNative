import { renderHook } from '@testing-library/react-native';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';
import { useKeepBottomOnResize } from '../useKeepBottomOnResize';

const layoutOf = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height } } }) as LayoutChangeEvent;

interface IListState {
	scroll: number;
	isFollowingEnd?: boolean;
	isWithinMaintainScrollAtEndThreshold?: boolean;
}

const renderKeepBottom = (listState: IListState, { isAnchored = true, isJumpScrolling = (): boolean => false } = {}) => {
	const scrollToOffset = jest.fn(() => Promise.resolve());
	const state = { isFollowingEnd: false, isWithinMaintainScrollAtEndThreshold: false, ...listState };
	const listRef = { current: { getState: () => state, scrollToOffset } } as unknown as TListRef;
	const utils = renderHook(
		({ dataKey }: { dataKey: number }) => useKeepBottomOnResize({ listRef, dataKey, isAnchored, isJumpScrolling }),
		{ initialProps: { dataKey: 0 } }
	);
	return { ...utils, scrollToOffset, state };
};

const place = (keepBottom: ReturnType<typeof useKeepBottomOnResize>, height: number) => {
	keepBottom.onLayout(layoutOf(height));
	keepBottom.onReady();
};

describe('useKeepBottomOnResize', () => {
	it('leaves layouts alone until the list has placed its rows', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });

		result.current.onLayout(layoutOf(800));
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('scrolls by the height the list lost, so the bottom row stays in place', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });

		place(result.current, 800);
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 800, animated: false });
	});

	it('scrolls back by the height the list regained, below zero too so the list can clamp to its top inset', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: -100 });

		place(result.current, 500);
		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: -400, animated: false });
	});

	it('includes all unapplied height changes when a newer offset replaces a deferred scroll', async () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });
		scrollToOffset.mockResolvedValueOnce(undefined).mockImplementationOnce(() => new Promise(() => {}));
		place(result.current, 800);
		result.current.onLayout(layoutOf(700));
		result.current.onLayout(layoutOf(600));
		await Promise.resolve();
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).toHaveBeenNthCalledWith(2, { offset: 700, animated: false });
		expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 800, animated: false });
	});

	it('discards a settled request that did not move the list', async () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 0 });
		place(result.current, 500);
		result.current.onLayout(layoutOf(600));
		await Promise.resolve();
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 100, animated: false });
	});

	it('uses the applied position when the list clamps an offset synchronously', () => {
		const { result, scrollToOffset, state } = renderKeepBottom({ scroll: 50 });
		place(result.current, 500);
		result.current.onLayout(layoutOf(600));
		state.scroll = 0;
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 100, animated: false });
	});

	it('drops the unapplied offset when a drag interrupts the resize', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });
		place(result.current, 800);
		result.current.onLayout(layoutOf(700));
		result.current.onScrollBeginDrag();
		result.current.onScrollEndDrag();
		result.current.onLayout(layoutOf(600));

		expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 600, animated: false });
	});

	it('leaves the list alone while it follows the end', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500, isFollowingEnd: true });

		place(result.current, 800);
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('leaves the list alone near the end, where the list keeps itself at the end', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 3400, isWithinMaintainScrollAtEndThreshold: true });

		place(result.current, 300);
		result.current.onLayout(layoutOf(600));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('leaves height changes under a dragging finger to the drag, also once the finger lifts', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });

		place(result.current, 500);
		result.current.onScrollBeginDrag();
		result.current.onLayout(layoutOf(600));
		result.current.onLayout(layoutOf(750));
		result.current.onScrollEndDrag();
		result.current.onMomentumScrollBegin();
		result.current.onMomentumScrollEnd();

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('leaves height changes during a glide to the glide, also once it stops', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });

		place(result.current, 500);
		result.current.onScrollBeginDrag();
		result.current.onScrollEndDrag();
		result.current.onMomentumScrollBegin();
		result.current.onLayout(layoutOf(600));
		result.current.onLayout(layoutOf(800));
		result.current.onMomentumScrollEnd();

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('keeps the bottom row again for height changes after a glide stops', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });

		place(result.current, 500);
		result.current.onMomentumScrollBegin();
		result.current.onLayout(layoutOf(800));
		result.current.onMomentumScrollEnd();
		result.current.onLayout(layoutOf(600));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 700, animated: false });
	});

	it('scrolls by the height a floating composer grew over the list, so the bottom row stays visible', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 });

		result.current.onReady();
		result.current.onCoveredFooterLayout(layoutOf(60));
		result.current.onCoveredFooterLayout(layoutOf(120));

		expect(scrollToOffset).toHaveBeenCalledTimes(1);
		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 560, animated: false });
	});

	it('scrolls back when the floating composer shrinks', () => {
		const { result, scrollToOffset, state } = renderKeepBottom({ scroll: 500 });

		result.current.onReady();
		result.current.onCoveredFooterLayout(layoutOf(120));
		state.scroll = 600;
		result.current.onCoveredFooterLayout(layoutOf(60));

		expect(scrollToOffset).toHaveBeenLastCalledWith({ offset: 540, animated: false });
	});

	it('leaves every resize in the live room to the native anchor', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 }, { isAnchored: false });

		place(result.current, 800);
		result.current.onLayout(layoutOf(500));
		result.current.onCoveredFooterLayout(layoutOf(60));
		result.current.onCoveredFooterLayout(layoutOf(120));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('leaves the composer growth to the list while it follows the end', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500, isFollowingEnd: true });

		result.current.onReady();
		result.current.onCoveredFooterLayout(layoutOf(60));
		result.current.onCoveredFooterLayout(layoutOf(120));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('leaves a jump scroll in flight alone', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 }, { isJumpScrolling: () => true });

		place(result.current, 800);
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('waits again after the window changes until the list has placed the new rows', () => {
		const { result, rerender, scrollToOffset } = renderKeepBottom({ scroll: 500 });

		place(result.current, 800);
		rerender({ dataKey: 1 });
		result.current.onLayout(layoutOf(500));
		expect(scrollToOffset).not.toHaveBeenCalled();

		result.current.onReady();
		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 200, animated: false });
	});
});
