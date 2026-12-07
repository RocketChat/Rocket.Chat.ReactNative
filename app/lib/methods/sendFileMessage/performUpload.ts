import { settings as RocketChatSettings } from '@rocket.chat/sdk';
import { Alert } from 'react-native';

import { type IUpload, type TUploadModel } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import i18n from '~/i18n';
import database from '~/lib/database';
import FileUpload from '../helpers/fileUpload';
import { type IFormData, type TUploadHeaders } from '../helpers/fileUpload/definitions';
import log from '../helpers/log';
import {
	beginUploadAttempt,
	createProgressWriter,
	createUploadRecord,
	destroyUploadRecord,
	endUploadAttempt,
	getUploadPath,
	isAttemptCancelled,
	markUploadAsError,
	saveUploadedFile,
	uploadQueue
} from './utils';
import { waitForFileMessage } from './fileMessage';
import { seedSentMediaCache } from './seedSentMediaCache';

export interface IUploadedFile {
	_id: string;
	url?: string;
}

export interface IUploadRequest<TResponse> {
	url: string;
	formData: IFormData[];
	isEncrypted: boolean;
	getUploadedFile: (response: TResponse) => IUploadedFile | undefined;
	confirm: (response: TResponse) => Promise<void>;
}

export const performUpload = async <TResponse>({
	rid,
	fileInfo,
	tmid,
	server,
	user,
	isRetry,
	prepareRequest
}: {
	rid: string;
	fileInfo: IUpload;
	tmid: string | undefined;
	server: string;
	user: Partial<Pick<IUser, 'id' | 'token'>>;
	isRetry?: boolean;
	prepareRequest: (headers: TUploadHeaders) => Promise<IUploadRequest<TResponse>>;
}): Promise<void> => {
	const uploadPath = getUploadPath(fileInfo.path, rid);
	if (uploadQueue[uploadPath]) {
		if (!isRetry) {
			Alert.alert(i18n.t('FileUpload_Error'), i18n.t('Upload_in_progress'));
		}
		return;
	}
	const attempt = beginUploadAttempt(uploadPath);
	const isCancelled = () => isAttemptCancelled(uploadPath, attempt);
	const db = database.active;
	const headers: TUploadHeaders = {
		...RocketChatSettings.customHeaders,
		'Content-Type': 'multipart/form-data',
		'X-Auth-Token': user.token,
		'X-User-Id': user.id
	};
	let uploadRecord: TUploadModel | null = null;
	let uploadedFileId: string | undefined;
	try {
		uploadRecord = await createUploadRecord({ rid, fileInfo, tmid });
		if (!uploadRecord || isCancelled()) {
			return;
		}
		const record = uploadRecord;
		const { url, formData, isEncrypted, getUploadedFile, confirm } = await prepareRequest(headers);
		if (isCancelled()) {
			return;
		}
		const upload = new FileUpload<TResponse>(url, headers, formData, createProgressWriter(record, db, isCancelled));
		attempt.start(upload);
		const response = await upload.send();
		if (isCancelled()) {
			return;
		}
		const uploadedFile = getUploadedFile(response);
		uploadedFileId = uploadedFile?._id;
		if (uploadedFile) {
			const cachedFileUri =
				!isEncrypted && uploadedFile.url
					? await seedSentMediaCache({ fileInfo, fileUrl: uploadedFile.url, server, user }).catch(error => {
							log(error);
							return null;
						})
					: null;
			await saveUploadedFile(record, { fileId: uploadedFile._id, cachedFileUri });
		}
		if (isCancelled()) {
			return;
		}
		await confirm(response);
		await waitForFileMessage(db, rid, uploadedFileId);
		await destroyUploadRecord(record);
	} catch (e) {
		if (isCancelled()) {
			return;
		}
		if (!uploadRecord) {
			throw e;
		}
		if (await waitForFileMessage(db, rid, uploadedFileId)) {
			await destroyUploadRecord(uploadRecord);
			return;
		}
		await markUploadAsError(uploadRecord);
		throw e;
	} finally {
		endUploadAttempt(uploadPath, attempt);
	}
};
