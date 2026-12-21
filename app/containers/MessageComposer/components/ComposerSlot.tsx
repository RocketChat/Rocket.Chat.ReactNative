import { type ReactNode, useEffect } from 'react';
import { type LayoutChangeEvent, StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useUpdateFloatingComposerHeight } from '../ComposerStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { currentSafeAreaDrop } from '../constants';
import { useComposerSafeAreaDrop } from '../hooks/useComposerSafeAreaDrop';
import { useIsComposerFloating } from '../hooks/useIsComposerFloating';

interface IComposerSlotProps {
	children: ReactNode;
	composerHeight: SharedValue<number>;
	keyboardHeight: SharedValue<number>;
}

export const ComposerSlot = ({ children, composerHeight, keyboardHeight }: IComposerSlotProps) => {
	const floating = useIsComposerFloating();
	const updateFloatingComposerHeight = useUpdateFloatingComposerHeight();
	const safeAreaDrop = useComposerSafeAreaDrop();
	const { bottom: bottomInset } = useSafeAreaInsets();

	useEffect(() => () => updateFloatingComposerHeight(0), [updateFloatingComposerHeight]);

	const aboveKeyboardStyle = useAnimatedStyle(() => ({
		bottom: keyboardHeight.value - currentSafeAreaDrop(safeAreaDrop, keyboardHeight.value, bottomInset)
	}));

	const handleLayout = (event: LayoutChangeEvent) => {
		const { height } = event.nativeEvent.layout;
		composerHeight.set(height);
		if (floating) {
			updateFloatingComposerHeight(height);
		}
	};

	return (
		<Animated.View style={floating ? [styles.floating, aboveKeyboardStyle] : undefined} onLayout={handleLayout}>
			{children}
		</Animated.View>
	);
};

const styles = StyleSheet.create({
	floating: {
		position: 'absolute',
		left: 0,
		right: 0,
		zIndex: 1
	}
});
