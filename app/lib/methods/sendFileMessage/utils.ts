import { type Database } from '@nozbe/watermelondb';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

import { type IUpload, type TUploadModel } from '~/definitions/IUpload';
import i18n from '~/i18n';
import database from '~/lib/database';
import log from '../helpers/log';
import { type IFileUpload } from '../helpers/fileUpload/definitions';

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
			const db = database.active;
			await db.write(async () => {
				await item.destroyPermanently();
			});
		} catch (e) {
			log(e);
		}
	}
}

export const markStaleUploadsAsError = async (uploads: TUploadModel[], rid: string): Promise<void> => {
	const staleUploads = uploads.filter(upload => !upload.error && !isUploadActive(upload.path, rid));
	await Promise.all(staleUploads.map(markUploadAsError));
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

export const markUploadAsError = (uploadRecord: TUploadModel): Promise<void> =>
	database.active
		.write(async () => {
			await uploadRecord.update(u => {
				u.error = true;
			});
		})
		.catch(log);

export const createUploadRecord = async ({
	rid,
	fileInfo,
	tmid,
	isForceTryAgain
}: {
	rid: string;
	fileInfo: IUpload;
	tmid: string | undefined;
	isForceTryAgain?: boolean;
}) => {
	const db = database.active;
	const uploadsCollection = db.get('uploads');
	const uploadPath = getUploadPath(fileInfo.path, rid);
	let uploadRecord: TUploadModel | null = null;
	try {
		uploadRecord = await uploadsCollection.find(uploadPath);
		if (uploadRecord.id) {
			if (isUploadActive(fileInfo.path, rid) && !isForceTryAgain) {
				Alert.alert(i18n.t('FileUpload_Error'), i18n.t('Upload_in_progress'));
				return [null, null];
			}
			// Record left behind by a crashed or failed upload: reset and reuse it.
			await db.write(async () => {
				await uploadRecord?.update(u => {
					u.error = false;
					u.progress = 0;
					u.ts = new Date();
					u.tmid = tmid;
					u.msg = fileInfo.msg;
					u.description = fileInfo.description;
					u.width = fileInfo.width;
					u.height = fileInfo.height;
				});
			});
		}
	} catch (error) {
		try {
			await db.write(async () => {
				uploadRecord = await uploadsCollection.create(u => {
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
			});
		} catch (e) {
			throw e;
		}
	}
	return [uploadPath, uploadRecord] as const;
};

export const copyFileToCacheDirectoryIfNeeded = async (path: string, name?: string) => {
	if (!path.startsWith('file://') && name) {
		if (!FileSystem.cacheDirectory) {
			throw new Error('No cache dir');
		}
		const newPath = `${FileSystem.cacheDirectory}/${name}`;
		await FileSystem.copyAsync({ from: path, to: newPath });
		return newPath;
	}
	return path;
};
