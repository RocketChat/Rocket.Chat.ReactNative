import { useState } from 'react';
import { type LayoutChangeEvent } from 'react-native';

import { useNativeHeaderHeight } from '~/lib/hooks/useNativeHeaderHeight';

export const useRoomTopInset = () => {
	const headerHeight = useNativeHeaderHeight();
	const [bannerHeight, setBannerHeight] = useState(0);

	const onBannerLayout = (event: LayoutChangeEvent) => setBannerHeight(event.nativeEvent.layout.height);

	return {
		headerHeight,
		topInset: headerHeight ? headerHeight + bannerHeight : 0,
		onBannerLayout
	};
};
