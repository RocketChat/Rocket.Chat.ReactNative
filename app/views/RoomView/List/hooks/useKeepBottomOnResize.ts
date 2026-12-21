import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

export const useKeepBottomOnResize = (listRef: TListRef, dataKey: number, isJumpScrolling: () => boolean) => {
	const latestHeight = useRef<number | null>(null);
	const coveredHeight = useRef(0);
	const pendingResize = useRef<{ scroll: number; offset: number } | null>(null);
	const placedDataKey = useRef<number | null>(null);
	const isDragging = useRef(false);
	const isGliding = useRef(false);

	const isPlaced = () => placedDataKey.current === dataKey;

	const keepBottomRow = (previousHeight: number | null, height: number | null) => {
		const list = listRef.current;
		if (
			!list ||
			previousHeight == null ||
			height == null ||
			!isPlaced() ||
			isDragging.current ||
			isGliding.current ||
			isJumpScrolling()
		) {
			pendingResize.current = null;
			return;
		}
		if (previousHeight === height) {
			return;
		}
		const { isFollowingEnd, isWithinMaintainScrollAtEndThreshold, scroll } = list.getState();
		if (isFollowingEnd || isWithinMaintainScrollAtEndThreshold) {
			pendingResize.current = null;
			return;
		}
		const previousOffset = pendingResize.current?.scroll === scroll ? pendingResize.current.offset : scroll;
		const offset = previousOffset + previousHeight - height;
		const resize = { scroll, offset };
		pendingResize.current = resize;
		const clearIfLatest = () => {
			if (pendingResize.current === resize) {
				pendingResize.current = null;
			}
		};
		list.scrollToOffset({ offset, animated: false }).then(clearIfLatest, clearIfLatest);
	};

	const visibleHeight = () => (latestHeight.current == null ? null : latestHeight.current - coveredHeight.current);

	const onLayout = (event: LayoutChangeEvent) => {
		const previousHeight = visibleHeight();
		latestHeight.current = event.nativeEvent.layout.height;
		keepBottomRow(previousHeight, visibleHeight());
	};

	const onCoveredFooterLayout = (event: LayoutChangeEvent) => {
		const previousHeight = visibleHeight();
		coveredHeight.current = event.nativeEvent.layout.height;
		keepBottomRow(previousHeight, visibleHeight());
	};

	const onReady = () => {
		placedDataKey.current = dataKey;
		pendingResize.current = null;
	};

	const onScrollBeginDrag = () => {
		isDragging.current = true;
		isGliding.current = false;
		pendingResize.current = null;
	};

	const onScrollEndDrag = () => {
		isDragging.current = false;
	};

	const onMomentumScrollBegin = () => {
		isGliding.current = true;
		pendingResize.current = null;
	};

	const onMomentumScrollEnd = () => {
		isGliding.current = false;
	};

	return {
		onLayout,
		onCoveredFooterLayout,
		onReady,
		onScrollBeginDrag,
		onScrollEndDrag,
		onMomentumScrollBegin,
		onMomentumScrollEnd
	};
};
