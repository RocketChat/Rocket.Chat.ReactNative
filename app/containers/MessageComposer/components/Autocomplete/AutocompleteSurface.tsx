import { type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import { GlassView } from 'expo-glass-effect';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { GLASS_CORNER_RADIUS, GLASS_MARGIN } from '~/containers/MessageComposer/constants';
import { useStyle } from './styles';

interface IAutocompleteSurfaceProps {
	children: ReactNode;
	positionStyle: AnimatedStyle<ViewStyle>;
	backgroundColor?: string;
}

export const AutocompleteSurface = ({ children, positionStyle, backgroundColor }: IAutocompleteSurfaceProps) => {
	const { theme } = useTheme();
	const [styles] = useStyle();
	const insets = useSafeAreaInsets();
	const sides = { left: insets.left || GLASS_MARGIN, right: insets.right || GLASS_MARGIN };

	if (hasLiquidGlass) {
		return (
			<Animated.View style={[glassStyles.root, sides, positionStyle]}>
				<GlassView glassEffectStyle='regular' colorScheme={theme === 'light' ? 'light' : 'dark'} style={glassStyles.glass}>
					<View style={glassStyles.clip}>{children}</View>
				</GlassView>
			</Animated.View>
		);
	}

	return (
		<Animated.View style={[styles.root, backgroundColor ? { backgroundColor } : null, sides, positionStyle]}>
			{children}
		</Animated.View>
	);
};

const glassStyles = StyleSheet.create({
	root: {
		position: 'absolute',
		maxHeight: 216
	},
	glass: {
		borderRadius: GLASS_CORNER_RADIUS
	},
	clip: {
		borderRadius: GLASS_CORNER_RADIUS,
		overflow: 'hidden'
	}
});
