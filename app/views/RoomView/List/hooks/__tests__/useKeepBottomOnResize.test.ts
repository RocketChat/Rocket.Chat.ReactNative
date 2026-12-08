import { renderHook } from '@testing-library/react-native';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';
import { useKeepBottomOnResize } from '../useKeepBottomOnResize';

const layoutOf = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height } } }) as LayoutChangeEvent;

const renderKeepBottom = (scroll: number) => {
	const scrollToOffset = jest.fn();
	const listRef = { current: { getState: () => ({ scroll }), scrollToOffset } } as unknown as TListRef;
	const utils = renderHook(({ dataKey }: { dataKey: number }) => useKeepBottomOnResize(listRef, dataKey), {
		initialProps: { dataKey: 0 }
	});
	return { ...utils, scrollToOffset };
};

const placeScrolledUp = (keepBottom: ReturnType<typeof useKeepBottomOnResize>, height: number) => {
	keepBottom.onLayout(layoutOf(height));
	keepBottom.onReady();
	keepBottom.setAtEnd(false);
};

describe('useKeepBottomOnResize', () => {
	it('leaves layouts alone until the list has placed its rows', () => {
		const { result, scrollToOffset } = renderKeepBottom(500);

		result.current.setAtEnd(false);
		result.current.onLayout(layoutOf(800));
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('scrolls by the height the list lost, so the bottom row stays in place', () => {
		const { result, scrollToOffset } = renderKeepBottom(500);

		placeScrolledUp(result.current, 800);
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 800, animated: false });
	});

	it('scrolls back by the height the list regained, below zero too so the list can clamp to its top inset', () => {
		const { result, scrollToOffset } = renderKeepBottom(-100);

		placeScrolledUp(result.current, 500);
		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: -400, animated: false });
	});

	it('does nothing at the end, where the list keeps itself at the end', () => {
		const { result, scrollToOffset } = renderKeepBottom(500);

		result.current.onLayout(layoutOf(800));
		result.current.onReady();
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('waits for scrolling to stop, then makes up the whole height change at once', () => {
		const { result, scrollToOffset } = renderKeepBottom(500);

		placeScrolledUp(result.current, 500);
		result.current.setScrolling(true);
		result.current.onLayout(layoutOf(600));
		result.current.onLayout(layoutOf(800));
		expect(scrollToOffset).not.toHaveBeenCalled();

		result.current.setScrolling(false);

		expect(scrollToOffset).toHaveBeenCalledTimes(1);
		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 200, animated: false });
	});

	it('waits again after the window changes until the list has placed the new rows', () => {
		const { result, rerender, scrollToOffset } = renderKeepBottom(500);

		placeScrolledUp(result.current, 800);
		rerender({ dataKey: 1 });
		result.current.onLayout(layoutOf(500));
		expect(scrollToOffset).not.toHaveBeenCalled();

		result.current.onReady();
		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 200, animated: false });
	});
});
