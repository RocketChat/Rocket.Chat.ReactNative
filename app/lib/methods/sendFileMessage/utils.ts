import { type Database } from '@nozbe/watermelondb';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import * as FileSystem from 'expo-file-system/legacy';

import { type IUpload, type TUploadModel } from '~/definitions/IUpload';
import { type TAppDatabase } from '~/lib/database/interfaces';
import log from '../helpers/log';
import { type IFileUpload } from '../helpers/fileUpload/definitions';
import { hasFileMessage, waitForFileMessage } from './fileMessage';

export interface IUploadAttempt {
	start: (upload: IFileUpload) => void;
	cancel: () => void;
}

export const uploadQueue: { [index: string]: IUploadAttempt } = {};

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

const isFileMessageStored = (db: Database, rid: string, fileId: string | null | undefined): Promise<boolean> =>
	fileId ? hasFileMessage(db, { rid, fileId }) : Promise.resolve(false);

export const destroyUploadIfMessageSent = async (
	uploadRecord: TUploadModel,
	{ rid, fileId, waitForMessage }: { rid: string; fileId: string | null | undefined; waitForMessage: boolean }
): Promise<boolean> => {
	const findFileMessage = waitForMessage ? waitForFileMessage : isFileMessageStored;
	const isSent = await findFileMessage(uploadRecord.database, rid, fileId);
	if (isSent) {
		await destroyUploadRecord(uploadRecord);
	}
	return isSent;
};

const settleInactiveUpload = async (upload: TUploadModel, rid: string): Promise<void> => {
	if (await destroyUploadIfMessageSent(upload, { rid, fileId: upload.fileId, waitForMessage: true })) {
		return;
	}
	if (!upload.error && !isUploadActive(upload.path, rid)) {
		await markUploadAsError(upload);
	}
};

export const settleInactiveUploads = async (uploads: TUploadModel[], rid: string): Promise<void> => {
	const inactiveUploads = uploads.filter(upload => !isUploadActive(upload.path, rid));
	await Promise.all(inactiveUploads.map(upload => settleInactiveUpload(upload, rid).catch(log)));
};

export const createProgressWriter = (uploadRecord: TUploadModel, db: Database, isCancelled: () => boolean) => {
	let writtenProgress = uploadRecord.progress ?? 0;
	return async (loaded: number, total: number): Promise<void> => {
		const progress = Math.floor((loaded / total) * 100);
		if (progress === writtenProgress || isCancelled()) {
			return;
		}
		writtenProgress = progress;
		try {
			await db.write(async () => {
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
		const isAlreadySent = await destroyUploadIfMessageSent(existingRecord, {
			rid,
			fileId: existingRecord.fileId,
			waitForMessage: false
		});
		if (!isAlreadySent) {
			await resetUploadRecord(existingRecord, fileInfo, tmid);
			return existingRecord;
		}
		if (isRetry) {
			return null;
		}
	}
	return insertUploadRecord(db, { uploadPath, rid, fileInfo, tmid });
};

export const copyFileToCacheDirectoryIfNeeded = async (path: string, name?: string) => {
	if (!path.startsWith('file://') && name) {
		if (!FileSystem.cacheDirectory) {
			throw new Error('No cache dir');
		}
		const newPath = `${FileSystem.cacheDirectory}${name}`;
		await FileSystem.copyAsync({ from: path, to: newPath });
		return newPath;
	}
	return path;
};
