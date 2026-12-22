import { GlassView } from 'expo-glass-effect';
import { type PropsWithChildren } from 'react';
import { type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { useTheme } from '~/theme';

export const GLASS_CORNER_RADIUS = 24;

const styles = {
	banner: {
		marginHorizontal: 12,
		marginVertical: 6,
		borderRadius: GLASS_CORNER_RADIUS
	},
	card: {
		borderRadius: GLASS_CORNER_RADIUS
	},
	button: {
		borderRadius: 25
	},
	date: {
		borderRadius: 16
	}
} satisfies Record<string, ViewStyle>;

const STATIC_SHAPES: (keyof typeof styles)[] = ['card', 'date'];

interface IGlassSurfaceProps {
	shape: keyof typeof styles;
	style?: StyleProp<ViewStyle>;
	tintColor?: ColorValue;
}

export const GlassSurface = ({ children, shape, style, tintColor }: PropsWithChildren<IGlassSurfaceProps>) => {
	const { theme } = useTheme();
	if (!hasLiquidGlass) {
		return children;
	}

	return (
		<GlassView
			style={[styles[shape], style]}
			tintColor={tintColor}
			glassEffectStyle='regular'
			colorScheme={theme === 'light' ? 'light' : 'dark'}
			isInteractive={!STATIC_SHAPES.includes(shape)}>
			{children}
		</GlassView>
	);
};
