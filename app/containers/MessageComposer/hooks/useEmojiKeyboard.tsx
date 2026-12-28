import { createContext, useContext, useEffect, useState, type ReactElement } from 'react';
import { Keyboard } from 'react-native';
import { KeyboardController, KeyboardEvents, type NativeEvent, useKeyboardHandler } from 'react-native-keyboard-controller';
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useDebouncedCallback } from 'use-debounce';

import { isIOS } from '~/lib/methods/helpers/deviceInfo';

interface IEmojiKeyboardProvider {
	children: ReactElement | null;
}

const MAX_ACCESSORY_BAR_HEIGHT = 120;
const EMOJI_KEYBOARD_FIXED_HEIGHT = 250;
const KEYBOARD_OPEN_TIMEOUT = 750;

const useEmojiKeyboardState = () => {
	const showEmojiPickerSharedValue = useSharedValue(false);
	const showEmojiSearchbarSharedValue = useSharedValue(false);

	useEffect(() => {
		const subscription = KeyboardEvents.addListener('keyboardDidShow', function dismissKeyboardThatOutranPicker(e) {
			if (e.height > MAX_ACCESSORY_BAR_HEIGHT && showEmojiPickerSharedValue.get() && !showEmojiSearchbarSharedValue.get()) {
				KeyboardController.dismiss({ keepFocus: true });
			}
		});
		return () => subscription.remove();
	}, [showEmojiPickerSharedValue, showEmojiSearchbarSharedValue]);

	const [showEmojiKeyboard, setShowEmojiKeyboard] = useState(false);
	const [showEmojiSearchbar, setShowEmojiSearchbar] = useState(false);

	const { bottom } = useSafeAreaInsets();
	const height = useSharedValue(0);
	const keyboardHeight = useSharedValue(bottom);
	const previousHeight = useSharedValue(bottom);
	const keyboardProgress = useSharedValue(!isIOS && KeyboardController.isVisible() ? 1 : 0);
	const toolbarHeight = useSharedValue(0);

	useEffect(
		function restOnCurrentSafeArea() {
			const pickerOpen = showEmojiPickerSharedValue.get() || showEmojiSearchbarSharedValue.get();
			if (pickerOpen || height.get() > 0) {
				return;
			}
			keyboardHeight.set(bottom);
			previousHeight.set(bottom);
		},
		[bottom, height, keyboardHeight, previousHeight, showEmojiPickerSharedValue, showEmojiSearchbarSharedValue]
	);

	const updateHeight = (force: boolean = false) => {
		'worklet';

		if (!force && (showEmojiPickerSharedValue.get() || showEmojiSearchbarSharedValue.get())) {
			if (previousHeight.get() === EMOJI_KEYBOARD_FIXED_HEIGHT) {
				keyboardHeight.set(Math.max(EMOJI_KEYBOARD_FIXED_HEIGHT, height.get()));
			}
			return;
		}
		keyboardHeight.set(Math.max(bottom, height.get()));
		previousHeight.set(keyboardHeight.get());
	};

	const applyFixedPickerHeight = () => {
		'worklet';

		if (keyboardHeight.get() < MAX_ACCESSORY_BAR_HEIGHT) {
			keyboardHeight.set(EMOJI_KEYBOARD_FIXED_HEIGHT);
			previousHeight.set(keyboardHeight.get());
		}
	};

	const updateKeyboardFrame = ({ height: frameHeight, progress }: NativeEvent) => {
		'worklet';

		height.set(Math.max(frameHeight, 0));
		updateHeight();
		if (frameHeight < MAX_ACCESSORY_BAR_HEIGHT && showEmojiPickerSharedValue.get() && !showEmojiSearchbarSharedValue.get()) {
			applyFixedPickerHeight();
		}
		keyboardProgress.set(progress);
	};

	useKeyboardHandler(
		{
			onStart: e => {
				'worklet';

				if (e.height > MAX_ACCESSORY_BAR_HEIGHT && !showEmojiSearchbarSharedValue.get()) {
					showEmojiPickerSharedValue.set(false);
				}
			},
			onMove: e => {
				'worklet';

				const replacingPicker = height.get() === 0 && keyboardHeight.get() >= MAX_ACCESSORY_BAR_HEIGHT;
				if (replacingPicker && e.height < keyboardHeight.get()) {
					return;
				}
				updateKeyboardFrame(e);
			},
			onInteractive: updateKeyboardFrame,
			onEnd: updateKeyboardFrame
		},
		[bottom]
	);

	const releasePickerWithoutKeyboard = useDebouncedCallback(() => {
		if (!showEmojiPickerSharedValue.get() && height.get() < MAX_ACCESSORY_BAR_HEIGHT) {
			updateHeight();
		}
	}, KEYBOARD_OPEN_TIMEOUT);

	const openEmojiKeyboard = () => {
		releasePickerWithoutKeyboard.cancel();
		showEmojiPickerSharedValue.set(true);
	};

	const closeEmojiKeyboard = () => {
		showEmojiPickerSharedValue.set(false);
		releasePickerWithoutKeyboard();
	};

	const openEmojiSearchbar = () => {
		showEmojiSearchbarSharedValue.set(true);
	};

	const backToEmojiPicker = () => {
		showEmojiSearchbarSharedValue.set(false);
		Keyboard.dismiss();
	};

	const resetKeyboard = () => {
		releasePickerWithoutKeyboard.cancel();
		showEmojiSearchbarSharedValue.set(false);
		updateHeight(true);
		showEmojiPickerSharedValue.set(false);
	};

	useAnimatedReaction(
		() => showEmojiPickerSharedValue.value,
		(currentValue, previousValue) => {
			if (previousValue === null || currentValue === previousValue) {
				return;
			}
			if (currentValue === true) {
				applyFixedPickerHeight();
			}
			scheduleOnRN(setShowEmojiKeyboard, currentValue);
		},
		[showEmojiPickerSharedValue]
	);

	useAnimatedReaction(
		() => showEmojiSearchbarSharedValue.value,
		(currentValue, previousValue) => {
			if (previousValue === null || currentValue === previousValue) {
				return;
			}
			if (currentValue === true && previousHeight.value === EMOJI_KEYBOARD_FIXED_HEIGHT) {
				updateHeight();
			} else if (currentValue === false && showEmojiPickerSharedValue.value === true) {
				applyFixedPickerHeight();
			}
			scheduleOnRN(setShowEmojiSearchbar, currentValue);
		},
		[showEmojiSearchbarSharedValue]
	);

	return {
		showEmojiPickerSharedValue,
		showEmojiKeyboard,
		showEmojiSearchbarSharedValue,
		showEmojiSearchbar,
		keyboardHeight,
		keyboardProgress,
		toolbarHeight,
		openEmojiKeyboard,
		closeEmojiKeyboard,
		openEmojiSearchbar,
		backToEmojiPicker,
		resetKeyboard
	};
};

const EmojiKeyboardContext = createContext<ReturnType<typeof useEmojiKeyboardState> | null>(null);

export const EmojiKeyboardProvider = ({ children }: IEmojiKeyboardProvider) => {
	const keyboard = useEmojiKeyboardState();
	return <EmojiKeyboardContext.Provider value={keyboard}>{children}</EmojiKeyboardContext.Provider>;
};

export const useEmojiKeyboard = () => {
	const keyboard = useContext(EmojiKeyboardContext);
	if (!keyboard) {
		throw new Error('useEmojiKeyboard must be used within an EmojiKeyboardProvider');
	}
	return keyboard;
};
