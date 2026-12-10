import { type Database } from '@nozbe/watermelondb';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import { type IUpload, type TUploadModel } from '~/definitions/IUpload';
import database from '~/lib/database';
import { type TAppDatabase } from '~/lib/database/interfaces';
import log from '../helpers/log';
import { type IFileUpload } from '../helpers/fileUpload/definitions';
import { hasFileMessage, waitForFileMessage } from './fileMessage';

export interface IUploadAttempt {
	start: (upload: IFileUpload) => void;
	cancel: () => void;
	ownsRecord: boolean;
}

const uploadQueue: { [index: string]: IUploadAttempt } = {};
const recordRemovals: { [uploadPath: string]: Promise<void> } = {};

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
		cancel: () => fileUpload?.cancel(),
		ownsRecord: false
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
	if (attempt?.ownsRecord) {
		delete uploadQueue[uploadPath];
		attempt.cancel();
	}
	if (!item.id) {
		return;
	}
	const isUnclaimed = () => !uploadQueue[uploadPath]?.ownsRecord;
	const removal = destroyUploadRecord(item, isUnclaimed).catch(log);
	recordRemovals[uploadPath] = removal;
	await removal;
	if (recordRemovals[uploadPath] === removal) {
		delete recordRemovals[uploadPath];
	}
}

const isReopenedUploadDatabase = (uploadRecord: TUploadModel): boolean => {
	const { dbName } = uploadRecord.database.adapter;
	return database.active !== uploadRecord.database && !!dbName && database.active.adapter.dbName === dbName;
};

const getUploadDatabase = (uploadRecord: TUploadModel): Database =>
	isReopenedUploadDatabase(uploadRecord) ? database.active : uploadRecord.database;

const getCurrentUploadRecord = async (uploadRecord: TUploadModel): Promise<TUploadModel> => {
	if (!isReopenedUploadDatabase(uploadRecord)) {
		return uploadRecord;
	}
	return (await findUploadRecord(database.active, uploadRecord.id)) ?? uploadRecord;
};

const writeToCurrentUploadRecord = async (
	uploadRecord: TUploadModel,
	work: (currentRecord: TUploadModel) => Promise<unknown>
): Promise<void> => {
	const currentRecord = await getCurrentUploadRecord(uploadRecord);
	await currentRecord.database.write(async () => {
		if (currentRecord.syncStatus !== 'deleted') {
			await work(currentRecord);
		}
	});
};

export const destroyUploadRecord = (uploadRecord: TUploadModel, canDestroy: () => boolean = () => true): Promise<void> =>
	writeToCurrentUploadRecord(uploadRecord, async currentRecord => {
		if (canDestroy()) {
			await currentRecord.destroyPermanently();
		}
	});

export const waitForUploadMessage = (
	uploadRecord: TUploadModel,
	{ rid, fileId }: { rid: string; fileId: string | null | undefined }
): Promise<boolean> => waitForFileMessage(getUploadDatabase(uploadRecord), { rid, tmid: uploadRecord.tmid, fileId });

export const settleUpload = async (
	uploadRecord: TUploadModel,
	{ rid, fileId, canSettle }: { rid: string; fileId: string | null | undefined; canSettle: () => boolean }
): Promise<boolean> => {
	const fileIdBeforeWait = (await getCurrentUploadRecord(uploadRecord)).fileId;
	const isSent = await waitForUploadMessage(uploadRecord, { rid, fileId });
	await writeToCurrentUploadRecord(uploadRecord, async currentRecord => {
		if (currentRecord.fileId !== fileIdBeforeWait || !canSettle()) {
			return;
		}
		if (isSent) {
			await currentRecord.destroyPermanently();
			return;
		}
		if (!currentRecord.error) {
			await currentRecord.update(u => {
				u.error = true;
			});
		}
	});
	return isSent;
};

export const settleInactiveUploads = async (uploads: TUploadModel[], rid: string): Promise<void> => {
	const inactiveUploads = uploads.filter(upload => !isUploadActive(upload.path, rid));
	await Promise.all(
		inactiveUploads.map(upload =>
			settleUpload(upload, { rid, fileId: upload.fileId, canSettle: () => !isUploadActive(upload.path, rid) }).catch(log)
		)
	);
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
			await writeToCurrentUploadRecord(uploadRecord, currentRecord =>
				currentRecord.update(u => {
					u.progress = progress;
				})
			);
		} catch (e) {
			log(e);
		}
	};
};

export const saveUploadedFile = (
	uploadRecord: TUploadModel,
	{ fileId, cachedFileUri }: { fileId: string; cachedFileUri: string | null }
): Promise<void> =>
	writeToCurrentUploadRecord(uploadRecord, currentRecord =>
		currentRecord.update(u => {
			u.fileId = fileId;
			u.cachedFileUri = cachedFileUri;
		})
	);

const findUploadRecord = async (db: TAppDatabase, uploadPath: string): Promise<TUploadModel | null> => {
	try {
		return await db.get('uploads').find(uploadPath);
	} catch {
		return null;
	}
};

const resetUploadRecord = async (
	uploadRecord: TUploadModel,
	fileInfo: IUpload,
	tmid: string | undefined
): Promise<TUploadModel> => {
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
	return uploadRecord;
};

const insertUploadRecord = (
	db: TAppDatabase,
	{ uploadPath, rid, fileInfo, tmid }: { uploadPath: string; rid: string; fileInfo: IUpload; tmid: string | undefined }
): Promise<TUploadModel> => {
	const uploadsCollection = db.get('uploads');
	return uploadsCollection.create((u: TUploadModel) => {
		u._raw = sanitizedRaw({ id: uploadPath }, uploadsCollection.schema);
		Object.assign(u, fileInfo);
		u.ts = new Date();
		if (tmid) {
			u.tmid = tmid;
		}
		if (u.subscription) {
			u.subscription.id = rid;
		}
	});
};

const claimUploadRecord = (
	db: TAppDatabase,
	{
		reusableRecord,
		attempt,
		isRetry,
		...newRecord
	}: {
		reusableRecord: TUploadModel | null;
		attempt: IUploadAttempt;
		isRetry?: boolean;
		uploadPath: string;
		rid: string;
		fileInfo: IUpload;
		tmid: string | undefined;
	}
): Promise<TUploadModel | null> =>
	db.write(async () => {
		const isReusable = !!reusableRecord && reusableRecord.syncStatus !== 'deleted';
		if (!isReusable && isRetry) {
			return null;
		}
		const record = isReusable
			? await resetUploadRecord(reusableRecord, newRecord.fileInfo, newRecord.tmid)
			: await insertUploadRecord(db, newRecord);
		attempt.ownsRecord = true;
		return record;
	});

export const createUploadRecord = async ({
	db,
	rid,
	fileInfo,
	tmid,
	attempt,
	isRetry
}: {
	db: TAppDatabase;
	rid: string;
	fileInfo: IUpload;
	tmid: string | undefined;
	attempt: IUploadAttempt;
	isRetry?: boolean;
}): Promise<TUploadModel | null> => {
	const uploadPath = getUploadPath(fileInfo.path, rid);
	await recordRemovals[uploadPath];
	const existingRecord = await findUploadRecord(db, uploadPath);
	if (!existingRecord && isRetry) {
		return null;
	}
	if (existingRecord) {
		const { fileId, tmid: sentTmid } = existingRecord;
		const isAlreadySent = !!fileId && (await hasFileMessage(db, { rid, tmid: sentTmid, fileId }));
		if (!isAlreadySent) {
			return claimUploadRecord(db, { reusableRecord: existingRecord, attempt, isRetry, uploadPath, rid, fileInfo, tmid });
		}
		await destroyUploadRecord(existingRecord);
		if (isRetry) {
			return null;
		}
	}
	return claimUploadRecord(db, { reusableRecord: null, attempt, uploadPath, rid, fileInfo, tmid });
};
