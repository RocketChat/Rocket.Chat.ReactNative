import { useCallback, useMemo, useState } from 'react';
import { type LayoutChangeEvent, PixelRatio, StyleSheet, useWindowDimensions } from 'react-native';
import { shallowEqual } from 'react-redux';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { DisplayMode } from '~/lib/constants/constantDisplayMode';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import styles from '../styles';

export const useRowHeight = () => {
	const { rowHeight, rowHeightCondensed } = useResponsiveLayout();
	const { displayMode } = useAppSelector(state => state.sortPreferences, shallowEqual);
	return displayMode === DisplayMode.Condensed ? rowHeightCondensed : rowHeight;
};

const useSectionHeaderHeight = () => {
	const { fontScale } = useResponsiveLayout();
	return PixelRatio.roundToNearestPixel(
		2 * styles.groupTitleButton.paddingVertical + styles.groupTitle.lineHeight * fontScale + StyleSheet.hairlineWidth
	);
};

const countItemsFillingList = (offsets: number[], listHeight: number) => {
	const firstItemBelowList = offsets.findIndex(offset => offset >= listHeight);
	const itemCount = offsets.length - 1;
	return firstItemBelowList === -1 ? itemCount : Math.min(firstItemBelowList + 1, itemCount);
};

export const useListLayout = (items: ArrayLike<IRoomItem>) => {
	const rowHeight = useRowHeight();
	const sectionHeaderHeight = useSectionHeaderHeight();
	const { height: windowHeight } = useWindowDimensions();
	const [measuredListHeight, setMeasuredListHeight] = useState<number>();
	const listHeight = measuredListHeight ?? windowHeight;

	const offsets = useMemo(() => {
		const itemOffsets = [0];
		for (let index = 0; index < items.length; index += 1) {
			itemOffsets.push(itemOffsets[index] + (items[index].separator ? sectionHeaderHeight : rowHeight));
		}
		return itemOffsets;
	}, [items, rowHeight, sectionHeaderHeight]);

	const getItemLayout = useCallback(
		(_: unknown, index: number) => ({
			length: offsets[index + 1] - offsets[index],
			offset: offsets[index],
			index
		}),
		[offsets]
	);

	const onLayout = useCallback((event: LayoutChangeEvent) => setMeasuredListHeight(event.nativeEvent.layout.height), []);

	return { getItemLayout, onLayout, initialNumToRender: countItemsFillingList(offsets, listHeight) };
};
