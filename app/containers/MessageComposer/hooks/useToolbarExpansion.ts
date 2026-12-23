import { useKeyboardContext } from 'react-native-keyboard-controller';
import {
	cancelAnimation,
	ReduceMotion,
	type SharedValue,
	withDelay,
	useAnimatedReaction,
	useAnimatedStyle,
	useDerivedValue,
	useSharedValue,
	withTiming
} from 'react-native-reanimated';

import { useIsScreenReaderEnabled } from '~/lib/hooks/useIsScreenReaderEnabled';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { isExternalKeyboardConnected } from '~/lib/methods/helpers/externalInput';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { toolbarRowHeight } from '../constants';

const HARDWARE_KEYBOARD_DELAY = 120;

export const useToolbarExpansion = (focused: boolean, showingPicker: boolean, progress: SharedValue<number>) => {
	const { fontScaleLimited } = useResponsiveLayout();
	const { enabled } = useKeyboardContext();
	const screenReaderEnabled = useIsScreenReaderEnabled();
	const hardwareKeyboard = isExternalKeyboardConnected();
	const expandImmediately = screenReaderEnabled || showingPicker || !enabled || (!isIOS && hardwareKeyboard);
	const waitForKeyboardMotion = isIOS && hardwareKeyboard;
	const retainedExpansion = useSharedValue(0);
	const height = toolbarRowHeight(fontScaleLimited);

	useAnimatedReaction(
		() => {
			if (!focused) {
				return null;
			}
			return expandImmediately ? 1 : Math.min(1, Math.max(0, progress.get()));
		},
		(current, previous) => {
			if (current === null) {
				retainedExpansion.set(0);
			} else if (current === 1) {
				retainedExpansion.set(current);
			} else if (waitForKeyboardMotion && current === 0 && previous === null) {
				retainedExpansion.set(withDelay(HARDWARE_KEYBOARD_DELAY, withTiming(1, { duration: 120 }), ReduceMotion.Never));
			} else if (waitForKeyboardMotion && current > 0 && previous === 0) {
				cancelAnimation(retainedExpansion);
			} else if (current === 0 && previous && retainedExpansion.get() < 1) {
				retainedExpansion.set(previous);
				retainedExpansion.set(withTiming(1));
			}
		},
		[expandImmediately, focused, progress, waitForKeyboardMotion]
	);

	const expansion = useDerivedValue(() => {
		const movement = focused ? Math.min(1, progress.get()) : 0;
		return Math.max(retainedExpansion.get(), movement);
	});

	const style = useAnimatedStyle(() => {
		const current = expansion.get();
		return {
			height: height * current,
			opacity: current,
			overflow: current < 1 ? 'hidden' : 'visible'
		};
	});
	const rowHeight = useDerivedValue(() => height * expansion.get());

	return { style, rowHeight, expandedHeight: height };
};
