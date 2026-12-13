import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { type PropsWithChildren } from 'react';
import { type ViewStyle } from 'react-native';

import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { useTheme } from '~/theme';

export const hasLiquidGlass = isIOS && isLiquidGlassAvailable();

const styles = {
	banner: {
		marginHorizontal: 12,
		marginVertical: 6,
		borderRadius: 24
	},
	button: {
		borderRadius: 25
	},
	date: {
		borderRadius: 16
	}
} satisfies Record<string, ViewStyle>;

export const GlassSurface = ({ children, shape }: PropsWithChildren<{ shape: keyof typeof styles }>) => {
	const { theme, colors } = useTheme();
	if (!hasLiquidGlass) {
		return children;
	}

	return (
		<GlassView
			style={styles[shape]}
			tintColor={shape === 'button' ? colors.surfaceRoom : undefined}
			glassEffectStyle='regular'
			colorScheme={theme === 'light' ? 'light' : 'dark'}
			isInteractive={shape === 'banner'}>
			{children}
		</GlassView>
	);
};
