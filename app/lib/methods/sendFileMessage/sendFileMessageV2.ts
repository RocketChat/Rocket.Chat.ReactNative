import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { type TSendFileMessageFileInfo, type TUploadModel } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import database from '~/lib/database';
import { Encryption } from '~/lib/encryption';
import {
	copyFileToCacheDirectoryIfNeeded,
	createUploadRecord,
	deleteUploadCopy,
	endUpload,
	isUploadCancelled,
	persistUploadError,
	uploadQueue
} from './utils';
import FileUpload from '../helpers/fileUpload';
import { type IFormData } from '../helpers/fileUpload/definitions';
import fetch from '../helpers/fetch';

export async function sendFileMessageV2(
	rid: string,
	fileInfo: TSendFileMessageFileInfo,
	tmid: string | undefined,
	server: string,
	user: Partial<Pick<IUser, 'id' | 'token'>>,
	isForceTryAgain?: boolean
): Promise<void> {
	let uploadPath: string | null = '';
	let uploadRecord: TUploadModel | null;
	let upload: FileUpload | undefined;
	let fileUri: string | undefined;
	try {
		const { id, token } = user;
		const headers = {
			...RocketChatSettings.customHeaders,
			'Content-Type': 'multipart/form-data',
			'X-Auth-Token': token,
			'X-User-Id': id
		};
		const db = database.active;

		[uploadPath, uploadRecord] = await createUploadRecord({ rid, fileInfo, tmid, isForceTryAgain });
		if (!uploadPath || !uploadRecord) {
			return;
		}
		const { file, getContent, fileContent } = await Encryption.encryptFile(rid, fileInfo);
		fileUri = await copyFileToCacheDirectoryIfNeeded(file.path, file.name);

		const formData: IFormData[] = [];
		formData.push({
			name: 'file',
			type: file.type,
			filename: file.name,
			uri: fileUri
		});
		if (fileContent) {
			formData.push({
				name: 'content',
				data: JSON.stringify(fileContent)
			});
		}

		upload = new FileUpload(`${server}/api/v1/rooms.media/${rid}`, headers, formData, async (loaded, total) => {
			try {
				await db.write(async () => {
					await uploadRecord?.update(u => {
						u.progress = Math.floor((loaded / total) * 100);
					});
				});
			} catch (e) {
				console.error(e);
			}
		});
		uploadQueue[uploadPath] = upload;
		const response = await upload.send();

		let content;
		if (getContent) {
			content = await getContent(response.file._id, response.file.url);
		}
		await fetch(`${server}/api/v1/rooms.mediaConfirm/${rid}/${response.file._id}`, {
			method: 'POST',
			headers: {
				...headers,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				msg: (content ? '' : file.msg) || undefined,
				tmid: tmid || undefined,
				description: file.description || undefined,
				t: content ? 'e2e' : undefined,
				content
			})
		});
		await db.write(async () => {
			await uploadRecord?.destroyPermanently();
		});
	} catch (e: any) {
		console.error(e);
		if (upload && isUploadCancelled(uploadPath, upload)) {
			console.log('Upload cancelled');
		} else {
			await persistUploadError(fileInfo.path, rid);
			throw e;
		}
	} finally {
		if (upload) {
			endUpload(uploadPath, upload);
		}
		await deleteUploadCopy(fileUri);
	}
}
