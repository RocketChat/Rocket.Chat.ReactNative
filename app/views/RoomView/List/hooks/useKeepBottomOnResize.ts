import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

export const useKeepBottomOnResize = (listRef: TListRef, dataKey: number, isJumpScrolling: () => boolean) => {
	const latestHeight = useRef<number | null>(null);
	const pendingResize = useRef<{ scroll: number; offset: number } | null>(null);
	const placedDataKey = useRef<number | null>(null);
	const isDragging = useRef(false);
	const isGliding = useRef(false);

	const isPlaced = () => placedDataKey.current === dataKey;

	const onLayout = (event: LayoutChangeEvent) => {
		const list = listRef.current;
		const previousHeight = latestHeight.current;
		const height = event.nativeEvent.layout.height;
		latestHeight.current = height;
		if (!list || previousHeight == null || !isPlaced() || isDragging.current || isGliding.current || isJumpScrolling()) {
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

	return { onLayout, onReady, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollBegin, onMomentumScrollEnd };
};
