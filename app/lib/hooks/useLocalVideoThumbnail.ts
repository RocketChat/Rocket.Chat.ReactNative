import { useEffect, useSyncExternalStore } from 'react';

import { isMessageOnScreen } from '~/lib/methods/messagesOnScreen';
import { getCachedVideoThumbnail, loadVideoThumbnail, subscribeToVideoThumbnails } from '~/lib/methods/videoThumbnail';

export const useLocalVideoThumbnail = (localVideoUri: string | null, messageId?: string): string | null => {
	const thumbnailUri = useSyncExternalStore(subscribeToVideoThumbnails, () =>
		localVideoUri ? getCachedVideoThumbnail(localVideoUri) : null
	);

	useEffect(() => {
		if (localVideoUri) {
			loadVideoThumbnail(localVideoUri, () => !messageId || isMessageOnScreen(messageId));
		}
	}, [localVideoUri, messageId]);

	return thumbnailUri;
};
