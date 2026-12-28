import * as FileSystem from 'expo-file-system/legacy';
import * as mime from 'react-native-mime-types';
import isEmpty from 'lodash/isEmpty';
import { sha256 } from 'js-sha256';
import { type Model } from '@nozbe/watermelondb';

import { type IAttachment, type TAttachmentEncryption } from '~/definitions/IAttachment';
import { type TMessageModel } from '~/definitions/IMessage';
import { sanitizeLikeString } from '../database/utils';
import { store } from '../store/auxStore';
import log from './helpers/log';
import { emitter } from './helpers/emitter';
import { Encryption } from '../encryption';
import { getMessageById } from '../database/services/Message';
import { getThreadMessageById } from '../database/services/ThreadMessage';
import database from '../database';
import { getThreadById } from '../database/services/Thread';
import { headers } from './helpers/fetch';
import { AUTH_QUERY_PARAMS } from './helpers/formatAttachmentUrl';

export type MediaTypes = 'audio' | 'image' | 'video';
export type TDownloadState = 'to-download' | 'loading' | 'downloaded';
const defaultType = {
	audio: 'mp3',
	image: 'jpg',
	video: 'mp4'
};
export const LOCAL_DOCUMENT_DIRECTORY = FileSystem.documentDirectory;

const serverUrlParsedAsPath = (serverURL: string) => `${sanitizeLikeString(serverURL)}/`;

export const sanitizeFileName = (value: string) => {
	const extension = value.substring(value.lastIndexOf('.') + 1);
	const toSanitize = value.substring(0, value.lastIndexOf('.'));
	return `${sanitizeLikeString(toSanitize)}.${extension}`;
};

export const getFilename = ({
	title,
	url,
	type,
	mimeType
}: {
	title?: string;
	url?: string;
	type: MediaTypes;
	mimeType?: string;
}) => {
	const isTitleTyped = mime.lookup(title);
	const extension = getExtension(type, mimeType, url);
	if (isTitleTyped && title) {
		if (isTitleTyped === mimeType) {
			return title;
		}
		// removing any character sequence after the last dot
		const filenameWithoutWrongExtension = title.replace(/\.\w+$/, '');
		return `${filenameWithoutWrongExtension}.${extension}`;
	}

	const filenameFromUrl = url?.substring(url.lastIndexOf('/') + 1);
	const isFileNameFromUrlTyped = mime.lookup(filenameFromUrl);
	if (isFileNameFromUrlTyped && filenameFromUrl) {
		if (isFileNameFromUrlTyped === mimeType) {
			return filenameFromUrl;
		}
		// removing any character sequence after the last dot
		const filenameWithoutWrongExtension = filenameFromUrl.replace(/\.\w+$/, '');
		return `${filenameWithoutWrongExtension}.${extension}`;
	}

	return `${filenameFromUrl}.${extension}`;
};

const getExtension = (type: MediaTypes, mimeType?: string, url?: string) => {
	// support url with gif extension and mimetype undefined, ex.: using the app tenor and giphy.
	if (url?.split('.').pop() === 'gif') {
		return 'gif';
	}
	if (!mimeType) {
		return defaultType[type];
	}
	// support audio from older versions
	if (url?.split('.').pop() === 'm4a') {
		return 'm4a';
	}
	// The library is returning mpag instead of mp3 for audio/mpeg
	if (mimeType === 'audio/mpeg') {
		return 'mp3';
	}
	if (mimeType === 'audio/aac') {
		return 'aac';
	}
	// The return of mime.extension('video/quicktime') is .qt,
	// this format the iOS isn't recognize and can't save on gallery
	if (mimeType === 'video/quicktime') {
		return 'mov';
	}
	const extension = mime.extension(mimeType);
	// The mime.extension can return false when there aren't any extension
	if (!extension) {
		return defaultType[type];
	}
	return extension;
};

const ensureDirAsync = async (dir: string, intermediates = true): Promise<void> => {
	const info = await FileSystem.getInfoAsync(dir);
	if (info.exists && info.isDirectory) {
		return;
	}
	await FileSystem.makeDirectoryAsync(dir, { intermediates });
	return ensureDirAsync(dir, intermediates);
};

export const getFilePath = ({
	type,
	mimeType,
	urlToCache
}: {
	type: MediaTypes;
	mimeType?: string;
	urlToCache?: string;
}): string | null => {
	if (!urlToCache) {
		return null;
	}
	const folderPath = getFolderPath(urlToCache);
	const urlWithoutQueryString = urlToCache.split('?')[0];
	const filename = sanitizeFileName(getFilename({ type, mimeType, url: urlWithoutQueryString }));
	const urlHash = getUrlHash(urlToCache);
	if (!urlHash) {
		return `${folderPath}${filename}`;
	}
	const extensionIndex = filename.lastIndexOf('.');
	return `${folderPath}${filename.substring(0, extensionIndex)}-${urlHash}${filename.substring(extensionIndex)}`;
};

// The same query can arrive form-encoded (URLSearchParams) or raw, so hash its decoded form.
const decodeQueryPart = (part: string) => {
	try {
		return decodeURIComponent(part.replace(/\+/g, ' '));
	} catch {
		return part;
	}
};

const UPLOAD_PATH = /^\/file-upload\/[^/]+\/[^/]+$/;

// The cache folder and filename come from the key's last two path segments. Only the workspace's own
// relative upload path (/file-upload/<id>/<name>) is unique by those; any other key (a.com/x/img.png and
// b.com/x/img.png, /apps/a/charts/t.png and /apps/b/charts/t.png) hashes its location, and keys that
// differ only in the query (chart?c=1 and chart?c=2) hash the query.
const getUrlHash = (url: string): string => {
	const [location, ...query] = url.split('#')[0].split('?');
	const isUpload = UPLOAD_PATH.test(location);
	const params = query
		.join('?')
		.split('&')
		.filter(Boolean)
		.map(param => {
			const [key, ...value] = param.split('=');
			return [decodeQueryPart(key), decodeQueryPart(value.join('='))];
		})
		.filter(([key]) => !(Object.values(AUTH_QUERY_PARAMS) as string[]).includes(key));
	if (!params.length && isUpload) {
		return '';
	}
	return sha256(JSON.stringify(isUpload ? params : [location, params])).substring(0, 12);
};

const getFolderPath = (fileUrl: string) => {
	const serverUrl = store.getState().server.server;
	const serverUrlParsed = serverUrlParsedAsPath(serverUrl);
	const fileUrlWithoutQueryString = fileUrl.split('?')[0];
	const fileUrlSplitted = fileUrlWithoutQueryString.split('/');
	const messageId = fileUrlSplitted[fileUrlSplitted.length - 2];
	const folderPath = `${LOCAL_DOCUMENT_DIRECTORY}${serverUrlParsed}${messageId}/`;
	return folderPath;
};

export const getFileInfoAsync = async (filePath: string) => {
	const file = await FileSystem.getInfoAsync(filePath);
	return file;
};

export const getMediaCache = async ({
	type,
	mimeType,
	urlToCache
}: {
	type: MediaTypes;
	mimeType?: string;
	urlToCache?: string;
}) => {
	if (!urlToCache) {
		return null;
	}
	try {
		const folderPath = getFolderPath(urlToCache);
		const filePath = getFilePath({ type, mimeType, urlToCache });
		if (!filePath) {
			return null;
		}
		await ensureDirAsync(folderPath);
		const file = await getFileInfoAsync(filePath);
		return file;
	} catch (error) {
		log(error);
		return null;
	}
};

export const deleteMediaFiles = async (serverUrl: string): Promise<void> => {
	try {
		const serverUrlParsed = serverUrlParsedAsPath(serverUrl);
		const path = `${LOCAL_DOCUMENT_DIRECTORY}${serverUrlParsed}`;
		await FileSystem.deleteAsync(path, { idempotent: true });
	} catch (error) {
		log(error);
	}
};

const downloadQueue: { [index: string]: FileSystem.DownloadResumable } = {};

export const mediaDownloadKey = (messageUrl: string) => `${sanitizeLikeString(messageUrl)}`;

export function isDownloadActive(messageUrl: string): boolean {
	return !!downloadQueue[mediaDownloadKey(messageUrl)];
}

export async function cancelDownload(messageUrl: string): Promise<void> {
	const downloadKey = mediaDownloadKey(messageUrl);
	const download = downloadQueue[downloadKey];
	if (!isEmpty(download)) {
		delete downloadQueue[downloadKey];
		try {
			await download.cancelAsync();
		} catch {
			// Do nothing
		}
	}
}

const mapAttachments = (attachments: IAttachment[] | undefined, encryption: boolean): TMessageModel['attachments'] =>
	attachments?.map(att => ({
		...att,
		e2e: encryption ? 'done' : undefined
	}));

export const persistMessage = async (messageId: string, encryption: boolean) => {
	const db = database.active;

	await db.write(async () => {
		const batch: Model[] = [];
		const messageRecord = await getMessageById(messageId);
		if (messageRecord) {
			batch.push(
				messageRecord.prepareUpdate(m => {
					m.attachments = mapAttachments(m.attachments, encryption);
				})
			);
		}
		const threadRecord = await getThreadById(messageId);
		if (threadRecord) {
			batch.push(
				threadRecord.prepareUpdate(m => {
					m.attachments = mapAttachments(m.attachments, encryption);
				})
			);
		}
		const threadMessageRecord = await getThreadMessageById(messageId);
		if (threadMessageRecord) {
			batch.push(
				threadMessageRecord.prepareUpdate(m => {
					m.attachments = mapAttachments(m.attachments, encryption);
				})
			);
		}
		if (batch.length) {
			await db.batch(batch);
		}
	});
};

export function downloadMediaFile({
	messageId,
	type,
	mimeType,
	downloadUrl,
	cacheKey = downloadUrl,
	encryption,
	originalChecksum
}: {
	messageId: string;
	type: MediaTypes;
	mimeType?: string;
	downloadUrl: string;
	cacheKey?: string;
	encryption?: TAttachmentEncryption;
	originalChecksum?: string;
}): Promise<string> {
	return new Promise(async (resolve, reject) => {
		let downloadKey = '';
		let download: FileSystem.DownloadResumable | undefined;
		const emitResult = (uri: string) => {
			if (!downloadQueue[downloadKey] || downloadQueue[downloadKey] === download) {
				emitter.emit(`downloadMedia${downloadUrl}`, uri);
			}
		};
		try {
			const path = getFilePath({ type, mimeType, urlToCache: cacheKey });
			if (!path) {
				return reject();
			}
			downloadKey = mediaDownloadKey(downloadUrl);
			download = FileSystem.createDownloadResumable(downloadUrl, path, {
				headers: headers as Record<string, string>
			});
			downloadQueue[downloadKey] = download;
			const result = await download.downloadAsync();

			if (!result) {
				emitResult('');
				return reject();
			}

			if (encryption && originalChecksum) {
				const decryptedUri = await Encryption.addFileToDecryptFileQueue(messageId, result.uri, encryption, originalChecksum);
				if (!decryptedUri) {
					emitResult('');
					return reject();
				}
			}

			await persistMessage(messageId, !!encryption);

			emitResult(result.uri);
			return resolve(result.uri);
		} catch (e) {
			console.error(e);
			emitResult('');
			return reject();
		} finally {
			if (downloadQueue[downloadKey] === download) {
				delete downloadQueue[downloadKey];
			}
		}
	});
}
