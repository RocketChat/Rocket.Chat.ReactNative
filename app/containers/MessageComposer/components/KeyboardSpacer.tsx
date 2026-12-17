import { type ReactNode } from 'react';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { useComposerSharing } from '../ComposerStore';
import { currentSafeAreaDrop } from '../constants';
import { useComposerSafeAreaDrop } from '../hooks/useComposerSafeAreaDrop';

interface IKeyboardSpacerProps {
	children: ReactNode;
	filled: boolean;
	keyboardHeight: SharedValue<number>;
	toolbarHeight: SharedValue<number>;
}

export const KeyboardSpacer = ({ children, filled, keyboardHeight, toolbarHeight }: IKeyboardSpacerProps) => {
	const { colors } = useTheme();
	const sharing = useComposerSharing();
	const { bottom } = useSafeAreaInsets();
	const floating = hasLiquidGlass && !sharing;
	const safeAreaDrop = useComposerSafeAreaDrop();
	const backgroundColor = filled || !hasLiquidGlass ? colors.surfaceLight : undefined;

	const heightStyle = useAnimatedStyle(() => ({ height: keyboardHeight.value }));
	const listBottomStyle = useAnimatedStyle(() => ({
		height:
			Math.max(keyboardHeight.value - bottom, 0) +
			toolbarHeight.value +
			safeAreaDrop -
			currentSafeAreaDrop(safeAreaDrop, keyboardHeight.value, bottom)
	}));

	if (!floating) {
		return <Animated.View style={[heightStyle, { backgroundColor }]}>{children}</Animated.View>;
	}

	return (
		<>
			<Animated.View style={listBottomStyle} />
			<Animated.View style={[styles.overlay, heightStyle, { backgroundColor }]}>{children}</Animated.View>
		</>
	);
};

const styles = StyleSheet.create({
	overlay: {
		position: 'absolute',
		left: 0,
		right: 0,
		bottom: 0
	}
});
