import { renderHook } from '@testing-library/react-native';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';
import { useKeepBottomOnResize } from '../useKeepBottomOnResize';

const layoutOf = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height } } }) as LayoutChangeEvent;

const renderKeepBottom = (state: { scroll: number; isAtEnd: boolean }) => {
	const scrollToOffset = jest.fn();
	const listRef = { current: { getState: () => state, scrollToOffset } } as unknown as TListRef;
	const { result } = renderHook(() => useKeepBottomOnResize(listRef));
	return { result, scrollToOffset };
};

describe('useKeepBottomOnResize', () => {
	it('leaves the first layout alone', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500, isAtEnd: false });

		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('scrolls by the height the list lost, so the bottom row stays in place', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500, isAtEnd: false });

		result.current.onLayout(layoutOf(800));
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 800, animated: false });
	});

	it('scrolls back by the height the list regained', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 800, isAtEnd: false });

		result.current.onLayout(layoutOf(500));
		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 500, animated: false });
	});

	it('lets offsets go below zero so the list can clamp to its top inset', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: -100, isAtEnd: false });

		result.current.onLayout(layoutOf(500));
		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: -400, animated: false });
	});

	it('does nothing at the end, where the list keeps itself at the end', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500, isAtEnd: true });

		result.current.onLayout(layoutOf(800));
		result.current.onLayout(layoutOf(500));

		expect(scrollToOffset).not.toHaveBeenCalled();
	});

	it('waits for the drag to end, then makes up the whole height change at once', () => {
		const { result, scrollToOffset } = renderKeepBottom({ scroll: 500, isAtEnd: false });

		result.current.onLayout(layoutOf(500));
		result.current.setDragging(true);
		result.current.onLayout(layoutOf(600));
		result.current.setDragging(false);
		result.current.onLayout(layoutOf(800));

		expect(scrollToOffset).toHaveBeenCalledTimes(1);
		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 200, animated: false });
	});
});
