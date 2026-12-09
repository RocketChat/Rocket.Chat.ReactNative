import { settings as RocketChatSettings } from '@rocket.chat/sdk';
import { Alert } from 'react-native';

import { type IUpload, type TUploadModel } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import i18n from '~/i18n';
import database from '~/lib/database';
import FileUpload from '../helpers/fileUpload';
import { toFileUri } from '../helpers/toFileUri';
import { getMediaTypeFromMimeType } from '../helpers/getMediaTypeFromMimeType';
import { isPlayableVideoType } from '../helpers/isPlayableVideoType';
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
import { type ISentMediaCacheSeed, startSeedingSentMediaCache } from './seedSentMediaCache';
import { loadVideoThumbnail } from '../videoThumbnail';

interface IUploadedFile {
	_id: string;
	url?: string;
}

interface IUploadRequest<TResponse> {
	url: string;
	formData: IFormData[];
	getUploadedFile: (response: TResponse) => IUploadedFile | undefined;
	seedsMediaCache: boolean;
	confirm: (response: TResponse) => Promise<void>;
}

const isShownFirst = () => true;

const makeVideoThumbnail = async (fileInfo: IUpload): Promise<void> => {
	if (getMediaTypeFromMimeType(fileInfo.type) !== 'video' || !isPlayableVideoType(fileInfo.type)) {
		return;
	}
	try {
		await loadVideoThumbnail(toFileUri(fileInfo.path), isShownFirst);
	} catch (error) {
		log(error);
	}
};

const removeOnMessageArrival = async (
	uploadRecord: TUploadModel,
	{ rid, fileId, isCancelled }: { rid: string; fileId: string | undefined; isCancelled: () => boolean }
): Promise<void> => {
	try {
		await waitForUploadMessage(uploadRecord, { rid, fileId });
		await destroyUploadRecord(uploadRecord, () => !isCancelled());
	} catch (error) {
		log(error);
	}
};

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
	let isRemovedOnMessageArrival = false;
	let mediaCacheSeed: ISentMediaCacheSeed | null = null;
	try {
		await makeVideoThumbnail(fileInfo);
		uploadRecord = await createUploadRecord({ db: database.active, rid, fileInfo, tmid, isRetry });
		if (!uploadRecord) {
			return;
		}
		if (isCancelled()) {
			await discardCancelledUploadRecord(uploadRecord, rid);
			return;
		}
		const { url, formData, getUploadedFile, seedsMediaCache, confirm } = await prepareRequest(headers);
		if (isCancelled()) {
			return;
		}
		mediaCacheSeed = seedsMediaCache ? startSeedingSentMediaCache({ fileInfo, server }) : null;
		const upload = new FileUpload<TResponse>(url, headers, formData, createProgressWriter(uploadRecord, isCancelled));
		attempt.start(upload);
		const response = await upload.send();
		if (isCancelled()) {
			return;
		}
		const uploadedFile = getUploadedFile(response);
		uploadedFileId = uploadedFile?._id;
		const cachedFileUri =
			mediaCacheSeed && uploadedFile?.url
				? await mediaCacheSeed.place({ fileUrl: uploadedFile.url, user }).catch(error => {
						log(error);
						return null;
					})
				: null;
		if (isCancelled()) {
			return;
		}
		if (uploadedFile) {
			await saveUploadedFile(uploadRecord, { fileId: uploadedFile._id, cachedFileUri }).catch(log);
		}
		if (isCancelled()) {
			return;
		}
		await confirm(response);
		isRemovedOnMessageArrival = true;
		removeOnMessageArrival(uploadRecord, { rid, fileId: uploadedFileId, isCancelled }).finally(() =>
			endUploadAttempt(uploadPath, attempt)
		);
	} catch (e) {
		if (isCancelled()) {
			return;
		}
		if (!uploadRecord) {
			throw e;
		}
		const isSent = await settleUpload(uploadRecord, {
			rid,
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
		mediaCacheSeed?.discard().catch(log);
		if (!isRemovedOnMessageArrival) {
			endUploadAttempt(uploadPath, attempt);
		}
	}
};
