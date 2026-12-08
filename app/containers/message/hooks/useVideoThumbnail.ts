import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import { isMessageOnScreen } from '~/lib/methods/messagesOnScreen';
import { getCachedVideoThumbnail, loadVideoThumbnail, subscribeToVideoThumbnails } from '~/lib/methods/videoThumbnail';

export const useVideoThumbnail = (localVideoUri: string | null, messageId: string): string | null => {
	const thumbnailUri = useSyncExternalStore(subscribeToVideoThumbnails, () =>
		localVideoUri ? getCachedVideoThumbnail(localVideoUri) : null
	);
	const isOnScreen = useEffectEvent(() => isMessageOnScreen(messageId));

	useEffect(() => {
		if (localVideoUri) {
			loadVideoThumbnail(localVideoUri, () => isOnScreen());
		}
	}, [localVideoUri]);

	return thumbnailUri;
};
