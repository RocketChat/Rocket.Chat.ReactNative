import { type ReactNode } from 'react';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { useComposerSharing } from '../ComposerStore';

interface IKeyboardSpacerProps {
	children: ReactNode;
	filled: boolean;
	keyboardHeight: SharedValue<number>;
}

export const KeyboardSpacer = ({ children, filled, keyboardHeight }: IKeyboardSpacerProps) => {
	const { colors } = useTheme();
	const sharing = useComposerSharing();
	const { bottom } = useSafeAreaInsets();
	const floating = hasLiquidGlass && !sharing;
	const backgroundColor = filled || !hasLiquidGlass ? colors.surfaceLight : undefined;

	const heightStyle = useAnimatedStyle(() => ({ height: keyboardHeight.value }));
	const keyboardAboveSafeAreaStyle = useAnimatedStyle(() => ({ height: Math.max(keyboardHeight.value - bottom, 0) }));

	if (!floating) {
		return <Animated.View style={[heightStyle, { backgroundColor }]}>{children}</Animated.View>;
	}

	return (
		<>
			<Animated.View style={keyboardAboveSafeAreaStyle} />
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
