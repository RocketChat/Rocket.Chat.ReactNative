import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import { type IUpload, type TUploadModel } from '~/definitions/IUpload';
import { type TAppDatabase } from '~/lib/database/interfaces';
import log from '../helpers/log';
import { type IFileUpload } from '../helpers/fileUpload/definitions';
import { hasFileMessage, waitForFileMessage } from './fileMessage';

export interface IUploadAttempt {
	start: (upload: IFileUpload) => void;
	cancel: () => void;
}

const uploadQueue: { [index: string]: IUploadAttempt } = {};

export const getUploadPath = (path: string, rid: string) => `${path}-${rid}`;

export function isUploadActive(path: string, rid: string): boolean {
	return !!uploadQueue[getUploadPath(path, rid)];
}

export const beginUploadAttempt = (uploadPath: string): IUploadAttempt => {
	let fileUpload: IFileUpload | undefined;
	const attempt: IUploadAttempt = {
		start: upload => {
			fileUpload = upload;
		},
		cancel: () => fileUpload?.cancel()
	};
	uploadQueue[uploadPath] = attempt;
	return attempt;
};

export const isAttemptCancelled = (uploadPath: string, attempt: IUploadAttempt): boolean => uploadQueue[uploadPath] !== attempt;

export const endUploadAttempt = (uploadPath: string, attempt: IUploadAttempt): void => {
	if (uploadQueue[uploadPath] === attempt) {
		delete uploadQueue[uploadPath];
	}
};

export async function cancelUpload(item: TUploadModel, rid: string): Promise<void> {
	const uploadPath = getUploadPath(item.path, rid);
	const attempt = uploadQueue[uploadPath];
	delete uploadQueue[uploadPath];
	attempt?.cancel();
	if (item.id) {
		try {
			await destroyUploadRecord(item);
		} catch (e) {
			log(e);
		}
	}
}

export const destroyUploadRecord = async (uploadRecord: TUploadModel): Promise<void> => {
	if (uploadRecord.syncStatus === 'deleted') {
		return;
	}
	await uploadRecord.database.write(async () => {
		await uploadRecord.destroyPermanently();
	});
};

export const discardCancelledUploadRecord = async (uploadRecord: TUploadModel, rid: string): Promise<void> => {
	if (!isUploadActive(uploadRecord.path, rid)) {
		await destroyUploadRecord(uploadRecord);
	}
};

export const destroyUploadIfMessageArrives = async (
	uploadRecord: TUploadModel,
	rid: string,
	fileId: string | null | undefined
): Promise<boolean> => {
	const isSent = await waitForFileMessage(uploadRecord.database, rid, fileId);
	if (isSent) {
		await destroyUploadRecord(uploadRecord);
	}
	return isSent;
};

const settleInactiveUpload = async (upload: TUploadModel, rid: string): Promise<void> => {
	const awaitedFileId = upload.fileId;
	const isSent = await waitForFileMessage(upload.database, rid, awaitedFileId);
	await upload.database.write(async () => {
		const isStillInactive =
			upload.syncStatus !== 'deleted' && upload.fileId === awaitedFileId && !isUploadActive(upload.path, rid);
		if (!isStillInactive) {
			return;
		}
		if (isSent) {
			await upload.destroyPermanently();
			return;
		}
		if (!upload.error) {
			await upload.update(u => {
				u.error = true;
			});
		}
	});
};

export const settleInactiveUploads = async (uploads: TUploadModel[], rid: string): Promise<void> => {
	const inactiveUploads = uploads.filter(upload => !isUploadActive(upload.path, rid));
	await Promise.all(inactiveUploads.map(upload => settleInactiveUpload(upload, rid).catch(log)));
};

export const createProgressWriter = (uploadRecord: TUploadModel, isCancelled: () => boolean) => {
	let writtenProgress = uploadRecord.progress ?? 0;
	return async (loaded: number, total: number): Promise<void> => {
		const progress = Math.floor((loaded / total) * 100);
		if (progress === writtenProgress || isCancelled()) {
			return;
		}
		writtenProgress = progress;
		try {
			await uploadRecord.database.write(async () => {
				await uploadRecord.update(u => {
					u.progress = progress;
				});
			});
		} catch (e) {
			log(e);
		}
	};
};

export const saveUploadedFile = (
	uploadRecord: TUploadModel,
	{ fileId, cachedFileUri }: { fileId: string; cachedFileUri: string | null }
): Promise<void> =>
	uploadRecord.database.write(async () => {
		await uploadRecord.update(u => {
			u.fileId = fileId;
			u.cachedFileUri = cachedFileUri;
		});
	});

export const markUploadAsError = (uploadRecord: TUploadModel): Promise<void> =>
	uploadRecord.database
		.write(async () => {
			await uploadRecord.update(u => {
				u.error = true;
			});
		})
		.catch(log);

const findUploadRecord = async (db: TAppDatabase, uploadPath: string): Promise<TUploadModel | null> => {
	try {
		return await db.get('uploads').find(uploadPath);
	} catch {
		return null;
	}
};

const resetUploadRecord = async (uploadRecord: TUploadModel, fileInfo: IUpload, tmid: string | undefined): Promise<void> => {
	await uploadRecord.database.write(async () => {
		await uploadRecord.update(u => {
			u.error = false;
			u.progress = 0;
			u.fileId = null;
			u.cachedFileUri = null;
			u.ts = new Date();
			u.tmid = tmid;
			u.msg = fileInfo.msg;
			u.description = fileInfo.description;
			u.width = fileInfo.width;
			u.height = fileInfo.height;
		});
	});
};

const insertUploadRecord = (
	db: TAppDatabase,
	{ uploadPath, rid, fileInfo, tmid }: { uploadPath: string; rid: string; fileInfo: IUpload; tmid: string | undefined }
): Promise<TUploadModel> => {
	const uploadsCollection = db.get('uploads');
	return db.write(() =>
		uploadsCollection.create((u: TUploadModel) => {
			u._raw = sanitizedRaw({ id: uploadPath }, uploadsCollection.schema);
			Object.assign(u, fileInfo);
			u.ts = new Date();
			if (tmid) {
				u.tmid = tmid;
			}
			if (u.subscription) {
				u.subscription.id = rid;
			}
		})
	);
};

export const createUploadRecord = async ({
	db,
	rid,
	fileInfo,
	tmid,
	isRetry
}: {
	db: TAppDatabase;
	rid: string;
	fileInfo: IUpload;
	tmid: string | undefined;
	isRetry?: boolean;
}): Promise<TUploadModel | null> => {
	const uploadPath = getUploadPath(fileInfo.path, rid);
	const existingRecord = await findUploadRecord(db, uploadPath);
	if (existingRecord) {
		const { fileId } = existingRecord;
		const isAlreadySent = !!fileId && (await hasFileMessage(db, { rid, fileId }));
		if (!isAlreadySent) {
			await resetUploadRecord(existingRecord, fileInfo, tmid);
			return existingRecord;
		}
		await destroyUploadRecord(existingRecord);
		if (isRetry) {
			return null;
		}
	}
	return insertUploadRecord(db, { uploadPath, rid, fileInfo, tmid });
};
