import { type SharedValue, useDerivedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currentSafeAreaDrop } from '../constants';
import { useComposerSafeAreaDrop } from './useComposerSafeAreaDrop';

export const useComposerBottom = (keyboardHeight: SharedValue<number>) => {
	const safeAreaDrop = useComposerSafeAreaDrop();
	const { bottom } = useSafeAreaInsets();
	const composerBottom = useDerivedValue(
		() => keyboardHeight.value - currentSafeAreaDrop(safeAreaDrop, keyboardHeight.value, bottom)
	);
	return { composerBottom, restingComposerBottom: bottom - safeAreaDrop };
};
