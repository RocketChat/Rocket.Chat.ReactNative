import { renderHook } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { useGetItemLayout } from '../useGetItemLayout';

const ROW_HEIGHT = 76;
const FONT_SCALE = 1.5;
const HEADER_HEIGHT = 12 + 24 * FONT_SCALE + 12 + StyleSheet.hairlineWidth;

jest.mock('~/lib/hooks/useResponsiveLayout/useResponsiveLayout', () => ({
	useResponsiveLayout: () => ({ fontScale: 1.5, rowHeight: 76, rowHeightCondensed: 52 })
}));

jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: (selector: (state: unknown) => unknown) =>
		selector({ sortPreferences: { displayMode: jest.requireActual('~/lib/constants/constantDisplayMode').DisplayMode.Expanded } })
}));

const header = { rid: 'Teams', separator: true } as IRoomItem;
const room = (rid: string) => ({ rid }) as IRoomItem;

describe('useGetItemLayout', () => {
	it('sizes section headers by their own height and rooms by the row height', () => {
		const items = [header, room('a'), room('b'), { ...header, rid: 'Channels' }, room('c')];
		const { result } = renderHook(() => useGetItemLayout(items));

		expect(items.map((_, index) => result.current(items, index))).toEqual([
			{ index: 0, offset: 0, length: HEADER_HEIGHT },
			{ index: 1, offset: HEADER_HEIGHT, length: ROW_HEIGHT },
			{ index: 2, offset: HEADER_HEIGHT + ROW_HEIGHT, length: ROW_HEIGHT },
			{ index: 3, offset: HEADER_HEIGHT + 2 * ROW_HEIGHT, length: HEADER_HEIGHT },
			{ index: 4, offset: 2 * HEADER_HEIGHT + 2 * ROW_HEIGHT, length: ROW_HEIGHT }
		]);
	});

	it('uses the row height alone when the list has no sections', () => {
		const items = [room('a'), room('b')];
		const { result } = renderHook(() => useGetItemLayout(items));

		expect(result.current(items, 1)).toEqual({ index: 1, offset: ROW_HEIGHT, length: ROW_HEIGHT });
	});
});
