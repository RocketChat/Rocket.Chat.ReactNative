import { type ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { GlassView } from 'expo-glass-effect';

import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { GLASS_MARGIN } from '../constants';

const GLASS_CORNER_RADIUS = 24;

interface IComposerSurfaceProps {
	children: ReactNode;
	contentStyle?: StyleProp<ViewStyle>;
	highlightColor?: string;
	testID?: string;
}

export const ComposerSurface = ({ children, contentStyle, highlightColor, testID }: IComposerSurfaceProps) => {
	const { colors, theme } = useTheme();

	if (hasLiquidGlass) {
		return (
			<View testID={testID} style={styles.floating}>
				<GlassView
					glassEffectStyle='regular'
					colorScheme={theme === 'light' ? 'light' : 'dark'}
					tintColor={highlightColor}
					style={[styles.glass, contentStyle]}>
					{children}
				</GlassView>
			</View>
		);
	}

	return (
		<View
			testID={testID}
			style={[
				styles.bar,
				{ backgroundColor: highlightColor ?? colors.surfaceLight, borderTopColor: colors.strokeLight },
				contentStyle
			]}>
			{children}
		</View>
	);
};

const styles = StyleSheet.create({
	floating: {
		paddingHorizontal: GLASS_MARGIN,
		paddingVertical: GLASS_MARGIN
	},
	glass: {
		borderRadius: GLASS_CORNER_RADIUS
	},
	bar: {
		borderTopWidth: 1
	}
});
