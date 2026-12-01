import { useWindowDimensions } from 'react-native';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { type IContentWindow } from '../utils/createToggleSettle';

type TGetItemLayout = (data: unknown, index: number) => { length: number; offset: number };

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

	const viewportAt = (header: string, headerBottom: number): IContentWindow | undefined => {
		const headerIndex = findHeaderIndex(items, header);
		if (headerIndex === -1) {
			return undefined;
		}
		const { offset, length } = getItemLayout(items, headerIndex);
		const windowTopInContent = offset + length - headerBottom;
		const margin = windowHeight / 2;
		return { top: windowTopInContent - margin, bottom: windowTopInContent + windowHeight + margin };
	};

	return { viewportAt };
};
