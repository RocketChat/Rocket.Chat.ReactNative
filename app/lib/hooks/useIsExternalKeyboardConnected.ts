import { useSyncExternalStore } from 'react';

import { isExternalKeyboardConnected, subscribeExternalKeyboard } from '../methods/helpers/externalInput';

const subscribe = (onChange: () => void): (() => void) => subscribeExternalKeyboard(onChange);

export const useIsExternalKeyboardConnected = (): boolean => useSyncExternalStore(subscribe, isExternalKeyboardConnected);
