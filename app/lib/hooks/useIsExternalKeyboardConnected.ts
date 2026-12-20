import { useEffect, useState } from 'react';

import { isExternalKeyboardConnected, subscribeExternalKeyboard } from '../methods/helpers/externalInput';

export const useIsExternalKeyboardConnected = (): boolean => {
	const [connected, setConnected] = useState(isExternalKeyboardConnected);

	useEffect(() => subscribeExternalKeyboard(setConnected), []);

	return connected;
};
