import { useCallback, useMemo } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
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

export const useGetItemLayout = (items: ArrayLike<IRoomItem>) => {
	const rowHeight = useRowHeight();
	const sectionHeaderHeight = useSectionHeaderHeight();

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

	return getItemLayout;
};
