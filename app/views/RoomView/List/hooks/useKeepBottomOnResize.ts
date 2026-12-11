import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

export const useKeepBottomOnResize = (listRef: TListRef, dataKey: number, isJumpScrolling: () => boolean) => {
	const compensatedHeight = useRef<number | null>(null);
	const latestHeight = useRef<number | null>(null);
	const placedDataKey = useRef<number | null>(null);
	const isDragging = useRef(false);
	const isGliding = useRef(false);

	const isPlaced = () => placedDataKey.current === dataKey;

	const absorbHeightChange = () => {
		compensatedHeight.current = latestHeight.current;
	};

	const keepBottom = () => {
		const list = listRef.current;
		const previousHeight = compensatedHeight.current;
		const height = latestHeight.current;
		absorbHeightChange();
		if (!list || previousHeight == null || height == null || previousHeight === height || isJumpScrolling()) {
			return;
		}
		const { isFollowingEnd, isWithinMaintainScrollAtEndThreshold, scroll } = list.getState();
		if (isFollowingEnd || isWithinMaintainScrollAtEndThreshold) {
			return;
		}
		list.scrollToOffset({ offset: scroll + previousHeight - height, animated: false });
	};

	const onLayout = (event: LayoutChangeEvent) => {
		latestHeight.current = event.nativeEvent.layout.height;
		if (!isPlaced() || isDragging.current) {
			absorbHeightChange();
			return;
		}
		if (!isGliding.current) {
			keepBottom();
		}
	};

	const onReady = () => {
		placedDataKey.current = dataKey;
		absorbHeightChange();
	};

	const onScrollBeginDrag = () => {
		isDragging.current = true;
		isGliding.current = false;
		absorbHeightChange();
	};

	const onScrollEndDrag = () => {
		isDragging.current = false;
	};

	const onMomentumScrollBegin = () => {
		isGliding.current = true;
	};

	const onMomentumScrollEnd = () => {
		isGliding.current = false;
		if (isPlaced()) {
			keepBottom();
		}
	};

	return { onLayout, onReady, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd };
};
