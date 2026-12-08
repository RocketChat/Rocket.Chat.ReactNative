import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import { getCachedVideoThumbnail, loadVideoThumbnail, subscribeToVideoThumbnails } from '~/lib/methods/videoThumbnail';

export const useLocalVideoThumbnail = (localVideoUri: string | null, isOnScreen: () => boolean): string | null => {
	const thumbnailUri = useSyncExternalStore(subscribeToVideoThumbnails, () =>
		localVideoUri ? getCachedVideoThumbnail(localVideoUri) : null
	);
	const isOnScreenNow = useEffectEvent(isOnScreen);

	useEffect(() => {
		if (localVideoUri) {
			loadVideoThumbnail(localVideoUri, () => isOnScreenNow());
		}
	}, [localVideoUri]);

	return thumbnailUri;
};
