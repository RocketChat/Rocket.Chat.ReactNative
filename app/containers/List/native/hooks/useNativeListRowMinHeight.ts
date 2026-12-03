import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { BASE_HEIGHT } from '~/containers/List/constants';
import { ROW_MIN_HEIGHT } from '../styles';

export const useNativeListRowMinHeight = (contentHeight = BASE_HEIGHT) => {
	const { fontScale } = useResponsiveLayout();
	return Math.max(ROW_MIN_HEIGHT, contentHeight * fontScale);
};
