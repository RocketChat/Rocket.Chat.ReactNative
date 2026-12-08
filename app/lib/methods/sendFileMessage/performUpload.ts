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
	discardCancelledUploadRecord,
	endUploadAttempt,
	getUploadPath,
	isAttemptCancelled,
	isUploadActive,
	saveUploadedFile,
	settleUpload,
	waitForUploadMessage
} from './utils';
import { seedSentMediaCache } from './seedSentMediaCache';

interface IUploadedFile {
	_id: string;
	url?: string;
}

interface IUploadRequest<TResponse> {
	url: string;
	formData: IFormData[];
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
	if (isUploadActive(fileInfo.path, rid)) {
		if (!isRetry) {
			Alert.alert(i18n.t('FileUpload_Error'), i18n.t('Upload_in_progress'));
		}
		return;
	}
	const attempt = beginUploadAttempt(uploadPath);
	const isCancelled = () => isAttemptCancelled(uploadPath, attempt);
	const headers: TUploadHeaders = {
		...RocketChatSettings.customHeaders,
		'Content-Type': 'multipart/form-data',
		'X-Auth-Token': user.token,
		'X-User-Id': user.id
	};
	let uploadRecord: TUploadModel | null = null;
	let uploadedFileId: string | undefined;
	try {
		uploadRecord = await createUploadRecord({ db: database.active, rid, fileInfo, tmid, isRetry });
		if (!uploadRecord) {
			return;
		}
		if (isCancelled()) {
			await discardCancelledUploadRecord(uploadRecord, rid);
			return;
		}
		const { url, formData, getUploadedFile, confirm } = await prepareRequest(headers);
		if (isCancelled()) {
			return;
		}
		const upload = new FileUpload<TResponse>(url, headers, formData, createProgressWriter(uploadRecord, server, isCancelled));
		attempt.start(upload);
		const response = await upload.send();
		if (isCancelled()) {
			return;
		}
		const uploadedFile = getUploadedFile(response);
		uploadedFileId = uploadedFile?._id;
		const cachedFileUri = uploadedFile?.url
			? await seedSentMediaCache({ fileInfo, fileUrl: uploadedFile.url, server, user }).catch(error => {
					log(error);
					return null;
				})
			: null;
		if (isCancelled()) {
			return;
		}
		if (uploadedFile) {
			await saveUploadedFile(uploadRecord, server, { fileId: uploadedFile._id, cachedFileUri });
		}
		if (isCancelled()) {
			return;
		}
		await confirm(response);
		await waitForUploadMessage(uploadRecord, { rid, server, fileId: uploadedFileId });
		await destroyUploadRecord(uploadRecord, server);
	} catch (e) {
		if (isCancelled()) {
			return;
		}
		if (!uploadRecord) {
			throw e;
		}
		const isSent = await settleUpload(uploadRecord, {
			rid,
			server,
			fileId: uploadedFileId,
			canSettle: () => !isCancelled()
		}).catch(settleError => {
			log(settleError);
			return false;
		});
		if (isSent || isCancelled()) {
			return;
		}
		throw e;
	} finally {
		endUploadAttempt(uploadPath, attempt);
	}
};
