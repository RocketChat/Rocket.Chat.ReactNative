import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { type PropsWithChildren } from 'react';
import { StyleSheet } from 'react-native';

import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { useTheme } from '~/theme';

export const hasLiquidGlass = isIOS && isLiquidGlassAvailable();

const styles = StyleSheet.create({
	banner: {
		marginHorizontal: 12,
		marginVertical: 6,
		borderRadius: 24
	},
	button: {
		borderRadius: 25
	}
});

export const GlassSurface = ({ children, shape }: PropsWithChildren<{ shape: 'banner' | 'button' }>) => {
	const { theme } = useTheme();
	if (!hasLiquidGlass) {
		return children;
	}

	return (
		<GlassView
			style={shape === 'banner' ? styles.banner : styles.button}
			glassEffectStyle='regular'
			colorScheme={theme === 'light' ? 'light' : 'dark'}
			isInteractive>
			{children}
		</GlassView>
	);
};
