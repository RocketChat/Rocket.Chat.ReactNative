import { renderHook } from '@testing-library/react-native';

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
	it('spans the screen plus half a window on each side around the toggled header', () => {
		const { result } = renderHook(() => useToggleViewport(items, getItemLayout));
		const headerBottomOnScreen = 200;
		const windowTopInContent = 6 * ITEM_HEIGHT - headerBottomOnScreen;

		expect(result.current.viewportAt('Channels', headerBottomOnScreen)).toEqual({
			top: windowTopInContent - WINDOW_HEIGHT / 2,
			bottom: windowTopInContent + WINDOW_HEIGHT + WINDOW_HEIGHT / 2
		});
	});

	it('has no window when the toggled header is not in the list', () => {
		const { result } = renderHook(() => useToggleViewport(items, getItemLayout));

		expect(result.current.viewportAt('Teams', 200)).toBeUndefined();
	});
});
