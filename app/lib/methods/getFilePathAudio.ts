import { store } from '../store/auxStore';
import { getFilePath } from './handleMediaDownload';
import { getAttachmentDownloadUrl } from './helpers/formatAttachmentUrl';
import { getUserSelector } from '~/selectors/login';

export const getFilePathAudio = ({
	audioUrl,
	audioType,
	titleLink
}: {
	audioUrl?: string;
	audioType?: string;
	titleLink?: string;
}): string | null => {
	const { server } = store.getState().server;
	const { id: userId, token } = getUserSelector(store.getState());
	return getFilePath({
		urlToCache: getAttachmentDownloadUrl({ titleLink, mediaUrl: audioUrl, originalUrl: audioUrl, userId, token, server }),
		type: 'audio',
		mimeType: audioType
	});
};
