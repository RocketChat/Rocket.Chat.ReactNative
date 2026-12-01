import { act, renderHook } from '@testing-library/react-native';
import { type LayoutChangeEvent, StyleSheet } from 'react-native';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { useListLayout } from '../useListLayout';

const ROW_HEIGHT = 76;
const FONT_SCALE = 1.5;
const HEADER_HEIGHT = 12 + 24 * FONT_SCALE + 12 + StyleSheet.hairlineWidth;
const SCREEN_HEIGHT = 400;

jest.mock('~/lib/hooks/useResponsiveLayout/useResponsiveLayout', () => ({
	useResponsiveLayout: () => ({ fontScale: 1.5, rowHeight: 76, rowHeightCondensed: 52 })
}));

jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: (selector: (state: unknown) => unknown) =>
		selector({ sortPreferences: { displayMode: jest.requireActual('~/lib/constants/constantDisplayMode').DisplayMode.Expanded } })
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
	__esModule: true,
	default: () => ({ width: 300, height: 400, scale: 1, fontScale: 1 })
}));

const header = { rid: 'Teams', separator: true } as IRoomItem;
const room = (rid: string) => ({ rid }) as IRoomItem;
const rooms = (count: number) => Array.from({ length: count }, (_, index) => room(`room-${index}`));

describe('useListLayout', () => {
	it('sizes section headers by their own height and rooms by the row height', () => {
		const items = [header, room('a'), room('b'), { ...header, rid: 'Channels' }, room('c')];
		const { result } = renderHook(() => useListLayout(items));

		expect(items.map((_, index) => result.current.getItemLayout(items, index))).toEqual([
			{ index: 0, offset: 0, length: HEADER_HEIGHT },
			{ index: 1, offset: HEADER_HEIGHT, length: ROW_HEIGHT },
			{ index: 2, offset: HEADER_HEIGHT + ROW_HEIGHT, length: ROW_HEIGHT },
			{ index: 3, offset: HEADER_HEIGHT + 2 * ROW_HEIGHT, length: HEADER_HEIGHT },
			{ index: 4, offset: 2 * HEADER_HEIGHT + 2 * ROW_HEIGHT, length: ROW_HEIGHT }
		]);
	});

	it('uses the row height alone when the list has no sections', () => {
		const items = [room('a'), room('b')];
		const { result } = renderHook(() => useListLayout(items));

		expect(result.current.getItemLayout(items, 1)).toEqual({ index: 1, offset: ROW_HEIGHT, length: ROW_HEIGHT });
	});

	it('renders every row that starts on screen plus the first one below it', () => {
		const rowsStartingOnScreen = Math.ceil(SCREEN_HEIGHT / ROW_HEIGHT);
		const { result } = renderHook(() => useListLayout(rooms(20)));

		expect(result.current.initialNumToRender).toBe(rowsStartingOnScreen + 1);
	});

	it('renders more items when short section headers fill the screen', () => {
		const headers = Array.from({ length: 20 }, (_, index) => ({ ...header, rid: `section-${index}` }));
		const headersStartingOnScreen = Math.ceil(SCREEN_HEIGHT / HEADER_HEIGHT);
		const { result } = renderHook(() => useListLayout(headers));

		expect(result.current.initialNumToRender).toBe(headersStartingOnScreen + 1);
	});

	it('counts rows against the measured list height once the list lays out', () => {
		const listHeight = 200;
		const { result } = renderHook(() => useListLayout(rooms(20)));

		act(() => result.current.onLayout({ nativeEvent: { layout: { height: listHeight } } } as LayoutChangeEvent));

		expect(result.current.initialNumToRender).toBe(Math.ceil(listHeight / ROW_HEIGHT) + 1);
	});

	it('renders the whole list when it is shorter than the screen', () => {
		const { result } = renderHook(() => useListLayout(rooms(3)));

		expect(result.current.initialNumToRender).toBe(3);
	});
});
