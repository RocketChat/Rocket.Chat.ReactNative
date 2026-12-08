import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

export const useKeepBottomOnResize = (listRef: TListRef) => {
	const previousHeight = useRef<number | null>(null);
	const isDragging = useRef(false);

	const onLayout = (event: LayoutChangeEvent) => {
		const { height } = event.nativeEvent.layout;
		const heightChange = previousHeight.current == null ? 0 : previousHeight.current - height;
		previousHeight.current = height;
		const list = listRef.current;
		const state = list?.getState();
		if (!heightChange || isDragging.current || !state || state.isAtEnd) {
			return;
		}
		list?.scrollToOffset({ offset: state.scroll + heightChange, animated: false });
	};

	const setDragging = (dragging: boolean) => {
		isDragging.current = dragging;
	};

	return { onLayout, setDragging };
};
