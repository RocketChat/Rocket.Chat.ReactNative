import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';

type TGetItemLayout = (data: unknown, index: number) => { length: number; offset: number };

const UNBOUNDED_VIEWPORT = { top: -Infinity, bottom: Infinity };

const findHeaderIndex = (items: ArrayLike<IRoomItem>, header: string) => {
	for (let index = 0; index < items.length; index += 1) {
		if (items[index].separator && items[index].rid === header) {
			return index;
		}
	}
	return -1;
};

export const useToggleViewport = (items: ArrayLike<IRoomItem>, getItemLayout: TGetItemLayout) => {
	const { height: windowHeight } = useWindowDimensions();
	const [viewport, setViewport] = useState(UNBOUNDED_VIEWPORT);

	const captureViewport = (header: string, headerBottom: number) => {
		const headerIndex = findHeaderIndex(items, header);
		if (headerIndex === -1) {
			setViewport(UNBOUNDED_VIEWPORT);
			return;
		}
		const { offset, length } = getItemLayout(items, headerIndex);
		const windowTopInContent = offset + length - headerBottom;
		const margin = windowHeight / 2;
		setViewport({ top: windowTopInContent - margin, bottom: windowTopInContent + windowHeight + margin });
	};

	const isOutsideViewport = (index: number) => {
		const { offset, length } = getItemLayout(items, index);
		return offset + length < viewport.top || offset > viewport.bottom;
	};

	return { captureViewport, isOutsideViewport };
};
