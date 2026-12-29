import { useEffect, useState } from 'react';

import { useAppSelector } from '~/lib/hooks/useAppSelector';
import NativeVoipModule from '~/lib/native/NativeVoip';

export function useFullScreenIntentAccess(): boolean {
	const foreground = useAppSelector(state => state.app.foreground);
	const [enabled, setEnabled] = useState(() => NativeVoipModule.canUseFullScreenIntent());

	useEffect(() => {
		if (foreground) {
			setEnabled(NativeVoipModule.canUseFullScreenIntent());
		}
	}, [foreground]);

	return enabled;
}
