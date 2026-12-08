import { type IUpload } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import { copyToMediaCache } from '../handleMediaDownload';
import { formatAttachmentUrl } from '../helpers/formatAttachmentUrl';
import { toFileUri } from '../helpers/toFileUri';
import { getMediaTypeFromMimeType } from '../helpers/getMediaTypeFromMimeType';
import { copyVideoThumbnail } from '../videoThumbnail';

export const seedSentMediaCache = async ({
	fileInfo,
	fileUrl,
	server,
	user
}: {
	fileInfo: IUpload;
	fileUrl: string;
	server: string;
	user: Partial<Pick<IUser, 'id' | 'token'>>;
}): Promise<string | null> => {
	const type = getMediaTypeFromMimeType(fileInfo.type);
	if (!type) {
		return null;
	}
	const pickedFileUri = toFileUri(fileInfo.path);
	const cachedFileUri = await copyToMediaCache({
		type,
		mimeType: fileInfo.type,
		urlToCache: formatAttachmentUrl(fileUrl, user.id ?? '', user.token ?? '', server),
		sourceUri: pickedFileUri,
		serverUrl: server
	});
	if (type === 'video' && cachedFileUri) {
		await copyVideoThumbnail(pickedFileUri, cachedFileUri);
	}
	return cachedFileUri;
};
