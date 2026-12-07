import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

export const useKeepBottomOnResize = (listRef: TListRef) => {
	const previousHeight = useRef<number | null>(null);

	return (event: LayoutChangeEvent) => {
		const { height } = event.nativeEvent.layout;
		const heightChange = previousHeight.current == null ? 0 : previousHeight.current - height;
		previousHeight.current = height;
		const state = listRef.current?.getState();
		if (!heightChange || !state || state.isAtEnd) {
			return;
		}
		listRef.current?.scrollToOffset({ offset: Math.max(0, state.scroll + heightChange), animated: false });
	};
};
