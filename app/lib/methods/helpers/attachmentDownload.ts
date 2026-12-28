import { type IAttachment } from '~/definitions/IAttachment';
import { type MediaTypes } from '../handleMediaDownload';
import { formatAttachmentUrl } from './formatAttachmentUrl';

export const getAttachmentMediaType = (file: IAttachment): MediaTypes | null => {
	if (file.image_url) {
		return 'image';
	}
	if (file.video_url) {
		return 'video';
	}
	if (file.audio_url) {
		return 'audio';
	}
	return null;
};

export const getAttachmentMediaProperty = (file: IAttachment, fileType: MediaTypes, property: 'url' | 'type') =>
	file[`${fileType}_${property}`] || undefined;

export const getAttachmentOriginalUrl = (file: IAttachment): string | null =>
	file.image_url || file.video_url || file.audio_url || null;

const isAbsoluteUrl = (url: string) => /^[a-z][a-z0-9+.-]*:/i.test(url);

// Where a message attachment's media is downloaded from, and the key its cached file is named by.
// The url comes from the stored title_link, unless it is a local file written by older versions, else the
// media url. A relative stored url is the workspace's own, so it is its own key and the name does not move
// with CDN_PREFIX or the server's address; an absolute url keys by itself.
export const getAttachmentDownload = (
	file: IAttachment,
	{ userId, token, server }: { userId: string; token: string; server: string },
	fileType: MediaTypes = getAttachmentMediaType(file) ?? 'image'
): { url: string; cacheKey: string } => {
	const storedUrl =
		file.title_link && !file.title_link.startsWith('file://')
			? file.title_link
			: getAttachmentMediaProperty(file, fileType, 'url');
	const url = formatAttachmentUrl(storedUrl, userId, token, server, getAttachmentOriginalUrl(file));
	const cacheKey = storedUrl && !isAbsoluteUrl(storedUrl) ? `/${storedUrl.replace(/^\/+/, '')}` : url;
	return { url, cacheKey };
};
