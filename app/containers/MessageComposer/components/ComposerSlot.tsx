import { type ReactNode, useEffect } from 'react';
import { type LayoutChangeEvent, StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUpdateFloatingComposerHeight } from '../ComposerStore';
import { useIsComposerFloating } from '../hooks/useIsComposerFloating';

interface IComposerSlotProps {
	children: ReactNode;
	composerHeight: SharedValue<number>;
	composerBottom: SharedValue<number>;
}

export const ComposerSlot = ({ children, composerHeight, composerBottom }: IComposerSlotProps) => {
	const floating = useIsComposerFloating();
	const { left, right } = useSafeAreaInsets();
	const updateFloatingComposerHeight = useUpdateFloatingComposerHeight();

	useEffect(() => () => updateFloatingComposerHeight(0), [updateFloatingComposerHeight]);

	const aboveKeyboardStyle = useAnimatedStyle(() => ({
		bottom: composerBottom.value
	}));

	const handleLayout = (event: LayoutChangeEvent) => {
		const { height } = event.nativeEvent.layout;
		composerHeight.set(height);
		if (floating) {
			updateFloatingComposerHeight(height);
		}
	};

	return (
		<Animated.View
			pointerEvents='box-none'
			style={floating ? [styles.floating, { left, right }, aboveKeyboardStyle] : undefined}
			onLayout={handleLayout}>
			{children}
		</Animated.View>
	);
};

const styles = StyleSheet.create({
	floating: {
		position: 'absolute',
		zIndex: 1
	}
});
