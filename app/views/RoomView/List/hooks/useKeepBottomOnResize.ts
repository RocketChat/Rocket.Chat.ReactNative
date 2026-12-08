import { useRef } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';

export const useKeepBottomOnResize = (listRef: TListRef, dataKey: number) => {
	const compensatedHeight = useRef<number | null>(null);
	const latestHeight = useRef<number | null>(null);
	const placedDataKey = useRef<number | null>(null);
	const isScrolling = useRef(false);
	const isAtEnd = useRef(true);

	const keepBottom = () => {
		const list = listRef.current;
		const previousHeight = compensatedHeight.current;
		const height = latestHeight.current;
		compensatedHeight.current = height;
		if (!list || previousHeight == null || height == null || previousHeight === height || isAtEnd.current) {
			return;
		}
		list.scrollToOffset({ offset: list.getState().scroll + previousHeight - height, animated: false });
	};

	const onLayout = (event: LayoutChangeEvent) => {
		latestHeight.current = event.nativeEvent.layout.height;
		if (placedDataKey.current !== dataKey) {
			compensatedHeight.current = latestHeight.current;
			return;
		}
		if (!isScrolling.current) {
			keepBottom();
		}
	};

	const onReady = () => {
		placedDataKey.current = dataKey;
		compensatedHeight.current = latestHeight.current;
	};

	const setScrolling = (scrolling: boolean) => {
		isScrolling.current = scrolling;
		if (!scrolling && placedDataKey.current === dataKey) {
			keepBottom();
		}
	};

	const setAtEnd = (atEnd: boolean) => {
		isAtEnd.current = atEnd;
	};

	return { onLayout, onReady, setScrolling, setAtEnd };
};
