import { type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { type AnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GLASS_CORNER_RADIUS, GlassSurface } from '~/containers/GlassSurface';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { GLASS_MARGIN } from '~/containers/MessageComposer/constants';
import { AUTOCOMPLETE_MAX_HEIGHT, useStyle } from './styles';

interface IAutocompleteSurfaceProps {
	children: ReactNode;
	positionStyle: AnimatedStyle<ViewStyle>;
	backgroundColor?: string;
}

export const AutocompleteSurface = ({ children, positionStyle, backgroundColor }: IAutocompleteSurfaceProps) => {
	const [styles] = useStyle();
	const insets = useSafeAreaInsets();
	const sides = { left: insets.left || GLASS_MARGIN, right: insets.right || GLASS_MARGIN };

	if (hasLiquidGlass) {
		return (
			<Animated.View style={[glassStyles.root, sides, positionStyle]}>
				<GlassSurface shape='card'>
					<View style={glassStyles.clip}>{children}</View>
				</GlassSurface>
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
		maxHeight: AUTOCOMPLETE_MAX_HEIGHT
	},
	clip: {
		borderRadius: GLASS_CORNER_RADIUS,
		overflow: 'hidden'
	}
});
