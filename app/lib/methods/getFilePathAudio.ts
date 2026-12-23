import { type IAttachment } from '~/definitions/IAttachment';
import { store } from '../store/auxStore';
import { getFilePath } from './handleMediaDownload';
import { getAttachmentDownload } from './helpers/attachmentDownload';
import { getUserSelector } from '~/selectors/login';

export const getFilePathAudio = (attachment: IAttachment): string | null => {
	const { server } = store.getState().server;
	const { id: userId, token } = getUserSelector(store.getState());
	return getFilePath({
		urlToCache: getAttachmentDownload(attachment, { userId, token, server }, 'audio').cacheKey,
		type: 'audio',
		mimeType: attachment.audio_type
	});
};
