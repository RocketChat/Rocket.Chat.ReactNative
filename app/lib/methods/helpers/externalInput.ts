import { NativeEventEmitter, NativeModules } from 'react-native';

const ExternalInput = NativeModules.ExternalInput as { isExternalKeyboardConnected?: () => boolean } | undefined;

const KEYBOARD_CHANGED_EVENT = 'externalKeyboardChanged';

export const isExternalKeyboardConnected = (): boolean => {
	if (!ExternalInput?.isExternalKeyboardConnected) {
		return false;
	}
	return Boolean(ExternalInput.isExternalKeyboardConnected());
};

const keyboardEvents = ExternalInput ? new NativeEventEmitter(NativeModules.ExternalInput) : undefined;

export const subscribeExternalKeyboard = (onChange: () => void): (() => void) => {
	const subscription = keyboardEvents?.addListener(KEYBOARD_CHANGED_EVENT, onChange);
	return () => subscription?.remove();
};
