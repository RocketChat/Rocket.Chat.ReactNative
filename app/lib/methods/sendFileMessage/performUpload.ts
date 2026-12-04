import { type IUpload } from '~/definitions/IUpload';
import { type TFileUploadResponse } from '~/definitions/rest/v1/rooms';
import database from '~/lib/database';
import FileUpload from '../helpers/fileUpload';
import { type IFormData } from '../helpers/fileUpload/definitions';
import { createProgressWriter, createUploadRecord, endUpload, isUploadCancelled, persistUploadError, uploadQueue } from './utils';
import { waitForSentMessage } from './waitForSentMessage';

export interface IUploadRequest {
	url: string;
	headers: Record<string, string | undefined>;
	formData: IFormData[];
	confirm: (response: TFileUploadResponse) => Promise<string | undefined>;
}

export const performUpload = async ({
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
	prepareRequest: () => Promise<IUploadRequest>;
}): Promise<void> => {
	const db = database.active;
	let uploadPath: string | null = '';
	let upload: FileUpload | undefined;
	try {
		const [path, uploadRecord] = await createUploadRecord({ rid, fileInfo, tmid, isForceTryAgain });
		uploadPath = path;
		if (!uploadPath || !uploadRecord) {
			return;
		}
		const { url, headers, formData, confirm } = await prepareRequest();
		upload = new FileUpload(url, headers, formData, createProgressWriter(uploadRecord, db));
		uploadQueue[uploadPath] = upload;
		const response = await upload.send();
		const sentMessageId = await confirm(response);
		await waitForSentMessage(db, sentMessageId);
		await db.write(async () => {
			await uploadRecord.destroyPermanently();
		});
	} catch (e) {
		if (upload && isUploadCancelled(uploadPath, upload)) {
			return;
		}
		await persistUploadError(fileInfo.path, rid);
		throw e;
	} finally {
		if (upload) {
			endUpload(uploadPath, upload);
		}
	}
};
