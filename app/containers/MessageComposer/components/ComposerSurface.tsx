import { type ReactNode } from 'react';
import { type LayoutChangeEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { GlassView } from 'expo-glass-effect';

import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';

const GLASS_MARGIN = 8;
const GLASS_CORNER_RADIUS = 24;

interface IComposerSurfaceProps {
	children: ReactNode;
	contentStyle?: StyleProp<ViewStyle>;
	highlightColor?: string;
	nativeID?: string;
	testID?: string;
	onLayout?: (event: LayoutChangeEvent) => void;
}

export const ComposerSurface = ({
	children,
	contentStyle,
	highlightColor,
	nativeID,
	testID,
	onLayout
}: IComposerSurfaceProps) => {
	const { colors, theme } = useTheme();

	if (hasLiquidGlass) {
		return (
			<View nativeID={nativeID} testID={testID} onLayout={onLayout} style={styles.floating}>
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
			nativeID={nativeID}
			testID={testID}
			onLayout={onLayout}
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
