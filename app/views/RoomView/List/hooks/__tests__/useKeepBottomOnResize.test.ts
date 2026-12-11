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

const renderKeepBottom = (listState: IListState, isJumpScrolling = () => false) => {
	const scrollToOffset = jest.fn();
	const state = { isFollowingEnd: false, isWithinMaintainScrollAtEndThreshold: false, ...listState };
	const listRef = { current: { getState: () => state, scrollToOffset } } as unknown as TListRef;
	const utils = renderHook(({ dataKey }: { dataKey: number }) => useKeepBottomOnResize(listRef, dataKey, isJumpScrolling), {
		initialProps: { dataKey: 0 }
	});
	return { ...utils, scrollToOffset };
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

	it('leaves a jump scroll in flight alone', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500 }, () => true);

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
