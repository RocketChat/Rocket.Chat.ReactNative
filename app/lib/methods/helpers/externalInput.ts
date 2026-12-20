import { NativeEventEmitter, NativeModules } from 'react-native';

const ExternalInput = NativeModules.ExternalInput as { isExternalKeyboardConnected?: () => boolean } | undefined;

const KEYBOARD_CHANGED_EVENT = 'externalKeyboardChanged';

export const isExternalKeyboardConnected = (): boolean => {
	if (!ExternalInput?.isExternalKeyboardConnected) {
		return false;
	}
	return Boolean(ExternalInput.isExternalKeyboardConnected());
};

export const subscribeExternalKeyboard = (listener: (connected: boolean) => void): (() => void) => {
	if (!ExternalInput) {
		return () => {};
	}
	const subscription = new NativeEventEmitter(NativeModules.ExternalInput).addListener(KEYBOARD_CHANGED_EVENT, connected =>
		listener(Boolean(connected))
	);
	return () => subscription.remove();
};
