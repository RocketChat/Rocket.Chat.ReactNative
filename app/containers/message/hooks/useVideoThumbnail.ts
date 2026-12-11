import { useLocalVideoThumbnail } from '~/lib/hooks/useLocalVideoThumbnail';
import { isMessageOnScreen } from '~/lib/methods/messagesOnScreen';

export const useVideoThumbnail = (localVideoUri: string | null, messageId: string): string | null =>
	useLocalVideoThumbnail(localVideoUri, () => isMessageOnScreen(messageId));
