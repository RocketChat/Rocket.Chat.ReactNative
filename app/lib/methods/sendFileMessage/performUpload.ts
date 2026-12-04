import { type IUpload } from '~/definitions/IUpload';
import database from '~/lib/database';
import FileUpload from '../helpers/fileUpload';
import { type IFormData, type TUploadHeaders } from '../helpers/fileUpload/definitions';
import { createProgressWriter, createUploadRecord, endUpload, isUploadCancelled, markUploadAsError, uploadQueue } from './utils';
import { waitForSentMessage } from './waitForSentMessage';

export interface IUploadRequest<TResponse> {
	url: string;
	headers: TUploadHeaders;
	formData: IFormData[];
	confirm: (response: TResponse) => Promise<string | undefined>;
}

export const performUpload = async <TResponse>({
	rid,
	fileInfo,
	tmid,
	isForceTryAgain,
	prepareRequest
}: {
	rid: string;
	fileInfo: IUpload;
	tmid: string | undefined;
	isForceTryAgain?: boolean;
	prepareRequest: () => Promise<IUploadRequest<TResponse>>;
}): Promise<void> => {
	const db = database.active;
	const [uploadPath, uploadRecord] = await createUploadRecord({ rid, fileInfo, tmid, isForceTryAgain });
	if (!uploadPath || !uploadRecord) {
		return;
	}
	let upload: FileUpload<TResponse> | undefined;
	const isCancelled = () => !!upload && isUploadCancelled(uploadPath, upload);
	try {
		const { url, headers, formData, confirm } = await prepareRequest();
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
		await markUploadAsError(uploadRecord, db);
		throw e;
	} finally {
		if (upload) {
			endUpload(uploadPath, upload);
		}
	}
};
