import { type ReactNode } from 'react';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '~/theme';
import { useIsComposerFloating } from '../hooks/useIsComposerFloating';
import { useRestingComposerBottom } from '../hooks/useRestingComposerBottom';

interface IKeyboardSpacerProps {
	children: ReactNode;
	keyboardHeight: SharedValue<number>;
	composerBottom: SharedValue<number>;
	toolbarHeight: SharedValue<number>;
}

export const KeyboardSpacer = ({ children, keyboardHeight, composerBottom, toolbarHeight }: IKeyboardSpacerProps) => {
	const { colors } = useTheme();
	const floating = useIsComposerFloating();
	const { left, right } = useSafeAreaInsets();
	const restingComposerBottom = useRestingComposerBottom();
	const backgroundColor = children || !floating ? colors.surfaceLight : undefined;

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
			<Animated.View
				pointerEvents='box-none'
				style={[styles.overlay, heightStyle, { backgroundColor, paddingLeft: left, paddingRight: right }]}>
				{children}
			</Animated.View>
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
