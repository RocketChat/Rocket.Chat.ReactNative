import * as FileSystem from 'expo-file-system/legacy';
import ExpoQuickLook from '@magrinj/expo-quick-look';

import { LISTENER } from '~/containers/Toast';
import { type IAttachment } from '~/definitions/IAttachment';
import i18n from '~/i18n';
import EventEmitter from './events';
import { Encryption } from '~/lib/encryption';
import { sanitizeFileName } from '../handleMediaDownload';
import { headers } from './fetch';
import { isLocalFileUri } from './formatAttachmentUrl';
import { copyFileToCacheDirectoryIfNeeded } from './copyFileToCacheDirectoryIfNeeded';

export const getLocalFilePathFromFile = (localPath: string, attachment: IAttachment): string => `${localPath}${attachment.title}`;

export const fileDownload = async (url: string, attachment?: IAttachment, fileName?: string): Promise<string> => {
	let path = `${FileSystem.documentDirectory}`;
	if (fileName) {
		path = `${path}${sanitizeFileName(fileName)}`;
	}
	if (attachment?.title) {
		path = `${path}${sanitizeFileName(attachment.title)}`;
	}
	const file = await FileSystem.downloadAsync(url, path, { headers: headers as Record<string, string> });
	return file.uri;
};

export const fileDownloadAndPreview = async (url: string, attachment: IAttachment, messageId: string): Promise<void> => {
	try {
		let file = url;
		if (file.startsWith('content://')) {
			file = await copyFileToCacheDirectoryIfNeeded(file, sanitizeFileName(attachment.title || 'file'));
		} else if (!isLocalFileUri(file)) {
			file = await fileDownload(file, attachment);

			if (attachment.encryption) {
				if (!attachment.hashes?.sha256) {
					throw new Error('Missing checksum');
				}
				await Encryption.addFileToDecryptFileQueue(messageId, file, attachment.encryption, attachment.hashes?.sha256);
			}
		}

		await ExpoQuickLook.previewFile({ uri: file, editingMode: 'createCopy' });
	} catch (e) {
		EventEmitter.emit(LISTENER, { message: i18n.t('Error_Download_file') });
	}
};
