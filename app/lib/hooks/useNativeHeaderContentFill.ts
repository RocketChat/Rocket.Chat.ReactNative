import { useState } from 'react';
import { type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useNativeHeaderHeight } from '~/lib/hooks/useNativeHeaderHeight';

export const useNativeHeaderContentFill = (minimumBottomPadding: number) => {
	const headerHeight = useNativeHeaderHeight();
	const { bottom } = useSafeAreaInsets();
	const [viewportHeight, setViewportHeight] = useState(0);

	const onLayout = (event: LayoutChangeEvent) => setViewportHeight(event.nativeEvent.layout.height);
	const minHeight = headerHeight && viewportHeight ? viewportHeight - headerHeight - bottom : undefined;
	const bottomPadding = Math.max(minimumBottomPadding, bottom) - (headerHeight ? bottom : 0);

	const contentInsetAdjustmentBehavior = headerHeight ? 'automatic' : undefined;

	return { minHeight, bottomPadding, onLayout, contentInsetAdjustmentBehavior } as const;
};
