import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

interface IKeepBottomOnResizeInput {
	listRef: TListRef;
	dataKey: number;
	isAnchored: boolean;
	isJumpScrolling: () => boolean;
}

export const useKeepBottomOnResize = ({ listRef, dataKey, isAnchored, isJumpScrolling }: IKeepBottomOnResizeInput) => {
	const latestHeight = useRef<number | null>(null);
	const coveredHeight = useRef<number | null>(null);
	const pendingResize = useRef<{ scroll: number; offset: number } | null>(null);
	const placedDataKey = useRef<number | null>(null);
	const isDragging = useRef(false);
	const isGliding = useRef(false);

	const isPlaced = () => placedDataKey.current === dataKey;

	const keepBottomRow = (viewportLoss: number | null) => {
		const list = listRef.current;
		const isMoving = isDragging.current || isGliding.current || isJumpScrolling();
		if (!isAnchored || !list || viewportLoss == null || !isPlaced() || isMoving) {
			pendingResize.current = null;
			return;
		}
		if (viewportLoss === 0) {
			return;
		}
		const { isFollowingEnd, isWithinMaintainScrollAtEndThreshold, scroll } = list.getState();
		if (isFollowingEnd || isWithinMaintainScrollAtEndThreshold) {
			pendingResize.current = null;
			return;
		}
		const previousOffset = pendingResize.current?.scroll === scroll ? pendingResize.current.offset : scroll;
		const offset = previousOffset + viewportLoss;
		const resize = { scroll, offset };
		pendingResize.current = resize;
		const clearIfLatest = () => {
			if (pendingResize.current === resize) {
				pendingResize.current = null;
			}
		};
		list.scrollToOffset({ offset, animated: false }).then(clearIfLatest, clearIfLatest);
	};

	const onLayout = (event: LayoutChangeEvent) => {
		const previousHeight = latestHeight.current;
		latestHeight.current = event.nativeEvent.layout.height;
		keepBottomRow(previousHeight == null ? null : previousHeight - latestHeight.current);
	};

	const onCoveredFooterLayout = (event: LayoutChangeEvent) => {
		const previousCover = coveredHeight.current;
		coveredHeight.current = event.nativeEvent.layout.height;
		keepBottomRow(previousCover == null ? null : coveredHeight.current - previousCover);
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
