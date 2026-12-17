import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposerSharing } from '../ComposerStore';
import { restingSafeAreaDrop } from '../constants';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';

export const useComposerSafeAreaDrop = (): number => {
	const sharing = useComposerSharing();
	const { bottom } = useSafeAreaInsets();
	return hasLiquidGlass && !sharing ? restingSafeAreaDrop(bottom) : 0;
};
