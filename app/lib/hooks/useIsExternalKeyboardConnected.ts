import { useSyncExternalStore } from 'react';

import { isExternalKeyboardConnected, subscribeExternalKeyboard } from '../methods/helpers/externalInput';

export const useIsExternalKeyboardConnected = (): boolean =>
	useSyncExternalStore(subscribeExternalKeyboard, isExternalKeyboardConnected);
