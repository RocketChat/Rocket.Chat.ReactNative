import { useEffect, useSyncExternalStore } from 'react';

import { getCachedVideoThumbnail, loadVideoThumbnail, subscribeToVideoThumbnails } from '~/lib/methods/videoThumbnail';

const isAlwaysOnScreen = () => true;

export const useLocalVideoThumbnail = (localVideoUri: string | null): string | null => {
	const thumbnailUri = useSyncExternalStore(subscribeToVideoThumbnails, () =>
		localVideoUri ? getCachedVideoThumbnail(localVideoUri) : null
	);

	useEffect(() => {
		if (localVideoUri) {
			loadVideoThumbnail(localVideoUri, isAlwaysOnScreen);
		}
	}, [localVideoUri]);

	return thumbnailUri;
};
