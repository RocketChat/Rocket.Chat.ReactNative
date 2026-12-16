import { useContext } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoomTopInsetContext } from '~/views/RoomView/stores/RoomTopInsetContext';

export const useRoomListInsets = () => {
	const topInset = useContext(RoomTopInsetContext);
	const { top: safeAreaTop } = useSafeAreaInsets();
	const scrollViewTop = topInset ? safeAreaTop : 0;

	return {
		topInset,
		scrollViewTop,
		contentTopInset: topInset - scrollViewTop
	};
};
