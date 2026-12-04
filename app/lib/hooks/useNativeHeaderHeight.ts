import { useContext } from 'react';
import { HeaderHeightContext } from '@react-navigation/elements';

import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';

export const useNativeHeaderHeight = (): number => {
	const headerHeight = useContext(HeaderHeightContext) ?? 0;
	return hasNativeHeaderBar ? headerHeight : 0;
};
