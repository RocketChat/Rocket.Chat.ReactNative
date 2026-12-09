import { type IUpload } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import { discardStagedMediaFile, placeStagedMediaFile, stageMediaFile } from '../handleMediaDownload';
import { formatAttachmentUrl } from '../helpers/formatAttachmentUrl';
import log from '../helpers/log';
import { toFileUri } from '../helpers/toFileUri';
import { getMediaTypeFromMimeType } from '../helpers/getMediaTypeFromMimeType';
import { copyVideoThumbnail } from '../videoThumbnail';

export interface ISentMediaCacheSeed {
	place: (sentFile: { fileUrl: string; user: Partial<Pick<IUser, 'id' | 'token'>> }) => Promise<string | null>;
	discard: () => Promise<void>;
}

const noSeed: ISentMediaCacheSeed = {
	place: () => Promise.resolve(null),
	discard: () => Promise.resolve()
};

export const startSeedingSentMediaCache = ({ fileInfo, server }: { fileInfo: IUpload; server: string }): ISentMediaCacheSeed => {
	const type = getMediaTypeFromMimeType(fileInfo.type);
	if (!type) {
		return noSeed;
	}
	const pickedFileUri = toFileUri(fileInfo.path);
	const staging = stageMediaFile({ sourceUri: pickedFileUri, serverUrl: server });
	const stagedUri = staging.catch(() => null);
	return {
		place: async ({ fileUrl, user }) => {
			const cachedFileUri = await placeStagedMediaFile({
				stagedUri: await staging,
				type,
				mimeType: fileInfo.type,
				urlToCache: formatAttachmentUrl(fileUrl, user.id ?? '', user.token ?? '', server),
				serverUrl: server
			});
			if (type === 'video' && cachedFileUri) {
				await copyVideoThumbnail(pickedFileUri, cachedFileUri).catch(log);
			}
			return cachedFileUri;
		},
		discard: async () => {
			const uri = await stagedUri;
			if (uri) {
				discardStagedMediaFile(uri);
			}
		}
	};
};
