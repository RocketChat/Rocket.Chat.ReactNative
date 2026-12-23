import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import isEmpty from 'lodash/isEmpty';
import { Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

import { getUploadByPath } from '~/lib/database/services/Upload';
import { type IUpload, type TUploadModel } from '~/definitions/IUpload';
import i18n from '~/i18n';
import database from '~/lib/database';
import log from '../helpers/log';
import { random } from '../helpers/random';
import { type IFileUpload } from '../helpers/fileUpload/definitions';

export const uploadQueue: { [index: string]: IFileUpload } = {};

export const getUploadPath = (path: string, rid: string) => `${path}-${rid}`;

export class UploadNotSavedError extends Error {
	constructor(cause: unknown) {
		super('Upload failed before it was saved', { cause });
		this.name = 'UploadNotSavedError';
	}
}

export function isUploadActive(path: string, rid: string): boolean {
	return !!uploadQueue[getUploadPath(path, rid)];
}

export const isUploadCancelled = (uploadPath: string | null, upload: IFileUpload): boolean =>
	!uploadPath || uploadQueue[uploadPath] !== upload;

export const endUpload = (uploadPath: string | null, upload: IFileUpload): void => {
	if (uploadPath && uploadQueue[uploadPath] === upload) {
		delete uploadQueue[uploadPath];
	}
};

export async function cancelUpload(item: TUploadModel, rid: string): Promise<void> {
	const uploadPath = getUploadPath(item.path, rid);
	if (!isEmpty(uploadQueue[uploadPath])) {
		try {
			await uploadQueue[uploadPath].cancel();
		} catch {
			// Do nothing
		}
		delete uploadQueue[uploadPath];
	}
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

export const persistUploadError = async (path: string, rid: string) => {
	try {
		const db = database.active;
		const uploadRecord = await getUploadByPath(getUploadPath(path, rid));
		if (!uploadRecord) {
			return;
		}
		await db.write(async () => {
			await uploadRecord.update(u => {
				u.error = true;
			});
		});
	} catch {
		// Do nothing
	}
};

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
					u.msg = fileInfo.msg;
				});
			});
		}
	} catch (error) {
		try {
			await db.write(async () => {
				uploadRecord = await uploadsCollection.create(u => {
					u._raw = sanitizedRaw({ id: uploadPath }, uploadsCollection.schema);
					Object.assign(u, fileInfo);
					if (tmid) {
						u.tmid = tmid;
					}
					if (u.subscription) {
						u.subscription.id = rid;
					}
				});
			});
		} catch (e) {
			throw uploadRecord ? e : new UploadNotSavedError(e);
		}
	}
	return [uploadPath, uploadRecord] as const;
};

const getUploadCopiesDirectory = () => `${FileSystem.cacheDirectory}uploadCopies/`;

export const deleteUploadCopy = async (uri: string | undefined): Promise<void> => {
	const uploadCopiesDirectory = getUploadCopiesDirectory();
	if (!uri?.startsWith(uploadCopiesDirectory)) {
		return;
	}
	const [copyDirectory] = uri.slice(uploadCopiesDirectory.length).split('/');
	try {
		await FileSystem.deleteAsync(`${uploadCopiesDirectory}${copyDirectory}`, { idempotent: true });
	} catch (e) {
		log(e);
	}
};

export const copyFileToCacheDirectoryIfNeeded = async (path: string, name?: string) => {
	if (!path.startsWith('file://') && name) {
		if (!FileSystem.cacheDirectory) {
			throw new Error('No cache dir');
		}
		const copyDirectory = `${getUploadCopiesDirectory()}${random(17)}/`;
		const newPath = `${copyDirectory}${name}`;
		try {
			await FileSystem.makeDirectoryAsync(copyDirectory, { intermediates: true });
			await FileSystem.copyAsync({ from: path, to: newPath });
		} catch (e) {
			await deleteUploadCopy(newPath);
			throw e;
		}
		return newPath;
	}
	return path;
};
