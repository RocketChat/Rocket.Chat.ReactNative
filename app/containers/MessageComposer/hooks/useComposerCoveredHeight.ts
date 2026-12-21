import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFloatingComposerOverlap } from '../ComposerStore';
import { useComposerSafeAreaDrop } from './useComposerSafeAreaDrop';

export const useComposerCoveredHeight = (): number => {
	const overlap = useFloatingComposerOverlap();
	const { bottom } = useSafeAreaInsets();
	const safeAreaDrop = useComposerSafeAreaDrop();
	return overlap ? overlap + bottom - safeAreaDrop : 0;
};
