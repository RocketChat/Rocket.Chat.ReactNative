import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useComposerSafeAreaDrop } from './useComposerSafeAreaDrop';

export const useRestingComposerBottom = (): number => {
	const { bottom } = useSafeAreaInsets();
	const safeAreaDrop = useComposerSafeAreaDrop();
	return bottom - safeAreaDrop;
};
