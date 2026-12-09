import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import * as mime from 'react-native-mime-types';
import isEmpty from 'lodash/isEmpty';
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
import { random } from './helpers/random';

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
	urlToCache,
	serverUrl
}: {
	type: MediaTypes;
	mimeType?: string;
	urlToCache?: string;
	serverUrl?: string;
}): string | null => {
	if (!urlToCache) {
		return null;
	}
	const folderPath = getFolderPath(urlToCache, serverUrl);
	const urlWithoutQueryString = urlToCache.split('?')[0];
	const filename = sanitizeFileName(getFilename({ type, mimeType, url: urlWithoutQueryString }));
	const filePath = `${folderPath}${filename}`;
	return filePath;
};

const getFolderPath = (fileUrl: string, serverUrl = store.getState().server.server) => {
	const serverUrlParsed = serverUrlParsedAsPath(serverUrl);
	const fileUrlWithoutQueryString = fileUrl.split('?')[0];
	const fileUrlSplitted = fileUrlWithoutQueryString.split('/');
	const messageId = fileUrlSplitted[fileUrlSplitted.length - 2];
	const folderPath = `${LOCAL_DOCUMENT_DIRECTORY}${serverUrlParsed}${messageId}/`;
	return folderPath;
};

export const getCachedMediaUri = ({
	type,
	mimeType,
	urlToCache
}: {
	type: MediaTypes;
	mimeType?: string;
	urlToCache?: string;
}): string | null => {
	const filePath = getFilePath({ type, mimeType, urlToCache });
	if (!filePath) {
		return null;
	}
	try {
		return new File(filePath).exists ? filePath : null;
	} catch {
		return null;
	}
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

export const stageMediaFile = async ({ sourceUri, serverUrl }: { sourceUri: string; serverUrl: string }): Promise<string> => {
	const stagingFolder = `${LOCAL_DOCUMENT_DIRECTORY}${serverUrlParsedAsPath(serverUrl)}staging/`;
	await ensureDirAsync(stagingFolder);
	const stagedFile = new File(`${stagingFolder}${Date.now()}-${random(8)}.partial`);
	try {
		await new File(sourceUri).copy(stagedFile, { overwrite: true });
	} catch (error) {
		discardStagedMediaFile(stagedFile.uri);
		throw error;
	}
	return stagedFile.uri;
};

export const discardStagedMediaFile = (stagedUri: string): void => {
	const stagedFile = new File(stagedUri);
	if (stagedFile.exists) {
		stagedFile.delete();
	}
};

export const placeStagedMediaFile = async ({
	stagedUri,
	type,
	mimeType,
	urlToCache,
	serverUrl
}: {
	stagedUri: string;
	type: MediaTypes;
	mimeType?: string;
	urlToCache: string;
	serverUrl: string;
}): Promise<string | null> => {
	const filePath = getFilePath({ type, mimeType, urlToCache, serverUrl });
	if (!filePath) {
		discardStagedMediaFile(stagedUri);
		return null;
	}
	await ensureDirAsync(getFolderPath(urlToCache, serverUrl));
	await new File(stagedUri).move(new File(filePath), { overwrite: true });
	return filePath;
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
	if (!isEmpty(downloadQueue[downloadKey])) {
		try {
			await downloadQueue[downloadKey].cancelAsync();
		} catch {
			// Do nothing
		}
		delete downloadQueue[downloadKey];
	}
}

export const matchDownloadUrl = (att: IAttachment, downloadUrl: string) =>
	(att.image_url && downloadUrl.includes(att.image_url)) ||
	(att.audio_url && downloadUrl.includes(att.audio_url)) ||
	(att.video_url && downloadUrl.includes(att.video_url));

const mapAttachments = ({
	attachments,
	uri,
	encryption,
	downloadUrl
}: {
	attachments?: IAttachment[];
	uri: string;
	encryption: boolean;
	downloadUrl: string;
}): TMessageModel['attachments'] =>
	attachments?.map(att => ({
		...att,
		title_link: matchDownloadUrl(att, downloadUrl) ? uri : att.title_link,
		e2e: encryption ? 'done' : undefined
	}));

export const persistMessage = async (messageId: string, uri: string, encryption: boolean, downloadUrl: string) => {
	const db = database.active;

	await db.write(async () => {
		const batch: Model[] = [];
		const messageRecord = await getMessageById(messageId);
		if (messageRecord) {
			batch.push(
				messageRecord.prepareUpdate(m => {
					m.attachments = mapAttachments({ attachments: m.attachments, uri, encryption, downloadUrl });
				})
			);
		}
		const threadRecord = await getThreadById(messageId);
		if (threadRecord) {
			batch.push(
				threadRecord.prepareUpdate(m => {
					m.attachments = mapAttachments({ attachments: m.attachments, uri, encryption, downloadUrl });
				})
			);
		}
		const threadMessageRecord = await getThreadMessageById(messageId);
		if (threadMessageRecord) {
			batch.push(
				threadMessageRecord.prepareUpdate(m => {
					m.attachments = mapAttachments({ attachments: m.attachments, uri, encryption, downloadUrl });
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
	encryption,
	originalChecksum
}: {
	messageId: string;
	type: MediaTypes;
	mimeType?: string;
	downloadUrl: string;
	encryption?: TAttachmentEncryption;
	originalChecksum?: string;
}): Promise<string> {
	return new Promise(async (resolve, reject) => {
		let downloadKey = '';
		try {
			const path = getFilePath({ type, mimeType, urlToCache: downloadUrl });
			if (!path) {
				return reject();
			}
			downloadKey = mediaDownloadKey(downloadUrl);
			downloadQueue[downloadKey] = FileSystem.createDownloadResumable(downloadUrl, path, {
				headers: headers as Record<string, string>
			});
			const result = await downloadQueue[downloadKey].downloadAsync();

			if (!result) {
				return reject();
			}

			if (encryption && originalChecksum) {
				await Encryption.addFileToDecryptFileQueue(messageId, result.uri, encryption, originalChecksum);
			}

			await persistMessage(messageId, result.uri, !!encryption, downloadUrl);

			emitter.emit(`downloadMedia${downloadUrl}`, result.uri);
			return resolve(result.uri);
		} catch (e) {
			console.error(e);
			return reject();
		} finally {
			delete downloadQueue[downloadKey];
		}
	});
}
