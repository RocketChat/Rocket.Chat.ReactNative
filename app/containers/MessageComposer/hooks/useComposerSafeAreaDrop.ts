import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { restingSafeAreaDrop } from '../constants';
import { useIsComposerFloating } from './useIsComposerFloating';

export const useComposerSafeAreaDrop = (): number => {
	const floating = useIsComposerFloating();
	const { bottom } = useSafeAreaInsets();
	return floating ? restingSafeAreaDrop(bottom) : 0;
};
