import { type IUpload } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import { copyToMediaCache } from '../handleMediaDownload';
import { formatAttachmentUrl, toFileUri } from '../helpers/formatAttachmentUrl';
import { getMediaTypeFromMimeType } from '../helpers/getMediaTypeFromMimeType';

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
}): Promise<void> => {
	const type = getMediaTypeFromMimeType(fileInfo.type);
	if (!type) {
		return;
	}
	await copyToMediaCache({
		type,
		mimeType: fileInfo.type,
		urlToCache: formatAttachmentUrl(fileUrl, user.id ?? '', user.token ?? '', server),
		sourceUri: toFileUri(fileInfo.path)
	});
};
