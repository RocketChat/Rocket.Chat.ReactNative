import { store } from '../store/auxStore';
import { getFilePath } from './handleMediaDownload';
import { formatAttachmentUrl } from './helpers/formatAttachmentUrl';
import { getUserSelector } from '~/selectors/login';

// Builds the url the way useMediaAutoDownload does, so both land on the same cached file.
export const getFilePathAudio = ({ audioUrl, audioType }: { audioUrl?: string; audioType?: string }): string | null => {
	const { server } = store.getState().server;
	const { id: userId, token } = getUserSelector(store.getState());
	return getFilePath({
		urlToCache: formatAttachmentUrl(audioUrl, userId, token, server, audioUrl),
		type: 'audio',
		mimeType: audioType
	});
};
