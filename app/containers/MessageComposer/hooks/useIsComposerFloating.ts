import { useComposerSharing } from '../ComposerStore';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';

export const useIsComposerFloating = (): boolean => {
	const sharing = useComposerSharing();
	return hasLiquidGlass && !sharing;
};
