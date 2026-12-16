import { type ReactNode } from 'react';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import { type ViewStyle } from 'react-native';

import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';

interface IKeyboardSpacerProps {
	children: ReactNode;
	filled: boolean;
	heightStyle: AnimatedStyle<ViewStyle>;
}

export const KeyboardSpacer = ({ children, filled, heightStyle }: IKeyboardSpacerProps) => {
	const { colors } = useTheme();
	const backgroundColor = filled || !hasLiquidGlass ? colors.surfaceLight : undefined;

	return <Animated.View style={[heightStyle, { backgroundColor }]}>{children}</Animated.View>;
};
