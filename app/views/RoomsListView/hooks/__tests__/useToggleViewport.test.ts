import { act, renderHook } from '@testing-library/react-native';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { useToggleViewport } from '../useToggleViewport';

const ITEM_HEIGHT = 100;
const WINDOW_HEIGHT = 400;

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
	__esModule: true,
	default: () => ({ width: 300, height: 400, scale: 1, fontScale: 1 })
}));

const items = Array.from({ length: 20 }, (_, index) =>
	index === 5 ? ({ rid: 'Channels', separator: true } as IRoomItem) : ({ rid: `room-${index}` } as IRoomItem)
);
const getItemLayout = (_: unknown, index: number) => ({ length: ITEM_HEIGHT, offset: index * ITEM_HEIGHT, index });

describe('useToggleViewport', () => {
	it('treats every item as on screen before any toggle', () => {
		const { result } = renderHook(() => useToggleViewport(items, getItemLayout));

		expect(items.some((_, index) => result.current.isOutsideViewport(index))).toBe(false);
	});

	it('keeps items within half a window of the screen around the toggled header', () => {
		const { result } = renderHook(() => useToggleViewport(items, getItemLayout));
		const headerBottomOnScreen = 200;

		act(() => result.current.captureViewport('Channels', headerBottomOnScreen));

		const windowTopInContent = 6 * ITEM_HEIGHT - headerBottomOnScreen;
		const firstKeptOffset = windowTopInContent - WINDOW_HEIGHT / 2;
		const lastKeptOffset = windowTopInContent + WINDOW_HEIGHT + WINDOW_HEIGHT / 2;
		const kept = items.map((_, index) => index).filter(index => !result.current.isOutsideViewport(index));

		expect(kept).toEqual(
			items
				.map((_, index) => index)
				.filter(index => (index + 1) * ITEM_HEIGHT >= firstKeptOffset && index * ITEM_HEIGHT <= lastKeptOffset)
		);
		expect(result.current.isOutsideViewport(0)).toBe(true);
		expect(result.current.isOutsideViewport(19)).toBe(true);
	});

	it('treats every item as on screen when the toggled header is not in the list', () => {
		const { result } = renderHook(() => useToggleViewport(items, getItemLayout));

		act(() => result.current.captureViewport('Teams', 200));

		expect(items.some((_, index) => result.current.isOutsideViewport(index))).toBe(false);
	});
});
