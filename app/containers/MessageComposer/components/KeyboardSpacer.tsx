import { type ReactNode } from 'react';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { StyleSheet } from 'react-native';

import { useTheme } from '~/theme';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { useIsComposerFloating } from '../hooks/useIsComposerFloating';
import { useRestingComposerBottom } from '../hooks/useRestingComposerBottom';

interface IKeyboardSpacerProps {
	children: ReactNode;
	filled: boolean;
	keyboardHeight: SharedValue<number>;
	composerBottom: SharedValue<number>;
	toolbarHeight: SharedValue<number>;
}

export const KeyboardSpacer = ({ children, filled, keyboardHeight, composerBottom, toolbarHeight }: IKeyboardSpacerProps) => {
	const { colors } = useTheme();
	const floating = useIsComposerFloating();
	const restingComposerBottom = useRestingComposerBottom();
	const backgroundColor = filled || !hasLiquidGlass ? colors.surfaceLight : undefined;

	const heightStyle = useAnimatedStyle(() => ({ height: keyboardHeight.value }));
	const listBottomStyle = useAnimatedStyle(() => ({
		height: composerBottom.value - restingComposerBottom + toolbarHeight.value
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
