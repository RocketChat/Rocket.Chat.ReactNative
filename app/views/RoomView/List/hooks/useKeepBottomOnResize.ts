import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

export const useKeepBottomOnResize = (listRef: TListRef) => {
	const previousHeight = useRef<number | null>(null);
	const isDragging = useRef(false);

	const onLayout = (event: LayoutChangeEvent) => {
		const list = listRef.current;
		if (isDragging.current || !list) {
			return;
		}
		const { height } = event.nativeEvent.layout;
		const heightChange = previousHeight.current == null ? 0 : previousHeight.current - height;
		previousHeight.current = height;
		const state = list.getState();
		if (!heightChange || state.isAtEnd) {
			return;
		}
		list.scrollToOffset({ offset: state.scroll + heightChange, animated: false });
	};

	const setDragging = (dragging: boolean) => {
		isDragging.current = dragging;
	};

	return { onLayout, setDragging };
};
