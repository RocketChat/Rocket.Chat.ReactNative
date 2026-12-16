import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';

export const useScrollBottomInset = (): number => {
	const { bottom } = useSafeAreaInsets();
	return hasNativeHeaderBar ? 0 : bottom;
};
