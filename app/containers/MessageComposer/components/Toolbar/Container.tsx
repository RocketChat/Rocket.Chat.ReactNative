import { type ReactElement } from 'react';
import { View, useWindowDimensions } from 'react-native';

import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { FILLED_SIZES } from '../Buttons/BaseButton';

const VERTICAL_PADDING = 12;

export const Container = ({ children }: { children: (ReactElement | null)[] }): ReactElement => {
	const { fontScale } = useWindowDimensions();
	const minHeight = hasLiquidGlass ? FILLED_SIZES.box * fontScale + VERTICAL_PADDING * 2 : undefined;

	return (
		<View
			style={{
				flexDirection: 'row',
				alignItems: 'center',
				paddingVertical: VERTICAL_PADDING,
				minHeight
			}}>
			{children}
		</View>
	);
};
