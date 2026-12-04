import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { type IUpload } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import database from '~/lib/database';
import FileUpload from '../helpers/fileUpload';
import { type IFormData, type TUploadHeaders } from '../helpers/fileUpload/definitions';
import { createProgressWriter, createUploadRecord, endUpload, isUploadCancelled, markUploadAsError, uploadQueue } from './utils';
import { waitForSentMessage } from './waitForSentMessage';

export interface IUploadRequest<TResponse> {
	url: string;
	formData: IFormData[];
	confirm: (response: TResponse) => Promise<string | undefined>;
}

export const performUpload = async <TResponse>({
	rid,
	fileInfo,
	tmid,
	user,
	isForceTryAgain,
	prepareRequest
}: {
	rid: string;
	fileInfo: IUpload;
	tmid: string | undefined;
	user: Partial<Pick<IUser, 'id' | 'token'>>;
	isForceTryAgain?: boolean;
	prepareRequest: (headers: TUploadHeaders) => Promise<IUploadRequest<TResponse>>;
}): Promise<void> => {
	const db = database.active;
	const [uploadPath, uploadRecord] = await createUploadRecord({ rid, fileInfo, tmid, isForceTryAgain });
	if (!uploadPath || !uploadRecord) {
		return;
	}
	const headers: TUploadHeaders = {
		...RocketChatSettings.customHeaders,
		'Content-Type': 'multipart/form-data',
		'X-Auth-Token': user.token,
		'X-User-Id': user.id
	};
	let upload: FileUpload<TResponse> | undefined;
	const isCancelled = () => uploadRecord.syncStatus === 'deleted' || (!!upload && isUploadCancelled(uploadPath, upload));
	try {
		const { url, formData, confirm } = await prepareRequest(headers);
		if (isCancelled()) {
			return;
		}
		upload = new FileUpload<TResponse>(url, headers, formData, createProgressWriter(uploadRecord, db, isCancelled));
		uploadQueue[uploadPath] = upload;
		const response = await upload.send();
		const sentMessageId = await confirm(response);
		await waitForSentMessage(db, sentMessageId);
		await db.write(async () => {
			await uploadRecord.destroyPermanently();
		});
	} catch (e) {
		if (isCancelled()) {
			return;
		}
		await markUploadAsError(uploadRecord);
		throw e;
	} finally {
		if (upload) {
			endUpload(uploadPath, upload);
		}
	}
};
