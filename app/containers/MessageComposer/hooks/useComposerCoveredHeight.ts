import { useFloatingComposerOverlap } from '../ComposerStore';
import { useRestingComposerBottom } from './useRestingComposerBottom';

export const useComposerCoveredHeight = (): number => {
	const overlap = useFloatingComposerOverlap();
	const restingComposerBottom = useRestingComposerBottom();
	return overlap ? overlap + restingComposerBottom : 0;
};
