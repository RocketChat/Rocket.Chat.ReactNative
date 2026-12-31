import { type ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { GlassSurface } from '~/containers/GlassSurface';
import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { GLASS_MARGIN } from '../constants';

interface IComposerSurfaceProps {
	children: ReactNode;
	contentStyle?: StyleProp<ViewStyle>;
	highlightColor?: string;
	testID?: string;
}

export const ComposerSurface = ({ children, contentStyle, highlightColor, testID }: IComposerSurfaceProps) => {
	const { colors } = useTheme();

	if (hasLiquidGlass) {
		return (
			<View testID={testID} pointerEvents='box-none' style={styles.floating}>
				<GlassSurface shape='card' tintColor={highlightColor} style={contentStyle}>
					{children}
				</GlassSurface>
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
	bar: {
		borderTopWidth: 1
	}
});
