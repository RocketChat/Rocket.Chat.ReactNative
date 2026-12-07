import { type MediaTypes } from '../handleMediaDownload';

export const getMediaTypeFromMimeType = (mimeType?: string): MediaTypes | null => {
	const kind = mimeType?.split('/')[0];
	return kind === 'image' || kind === 'video' || kind === 'audio' ? kind : null;
};
