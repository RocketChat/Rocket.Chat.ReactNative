import { useEffect, useRef } from 'react';
import RNBootSplash from 'react-native-bootsplash';

export const useHideSplashWhenReady = (ready: boolean) => {
	const hidden = useRef(false);

	useEffect(() => {
		if (!ready || hidden.current) {
			return;
		}
		hidden.current = true;
		RNBootSplash.hide().catch(() => {});
	}, [ready]);
};
