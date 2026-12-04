import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { type TSendFileMessageFileInfo } from '~/definitions/IUpload';
import { type IUser } from '~/definitions/IUser';
import { Encryption } from '~/lib/encryption';
import { copyFileToCacheDirectoryIfNeeded } from './utils';
import { performUpload } from './performUpload';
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
	const headers = {
		...RocketChatSettings.customHeaders,
		'Content-Type': 'multipart/form-data',
		'X-Auth-Token': user.token,
		'X-User-Id': user.id
	};
	await performUpload({
		rid,
		fileInfo,
		tmid,
		isForceTryAgain,
		prepareRequest: async () => {
			const { file, getContent, fileContent } = await Encryption.encryptFile(rid, fileInfo);
			const fileUri = await copyFileToCacheDirectoryIfNeeded(file.path, file.name);

			const formData: IFormData[] = [{ name: 'file', type: file.type, filename: file.name, uri: fileUri }];
			if (fileContent) {
				formData.push({ name: 'content', data: JSON.stringify(fileContent) });
			}

			return {
				url: `${server}/api/v1/rooms.media/${rid}`,
				headers,
				formData,
				confirm: async response => {
					if (!('file' in response)) {
						throw new Error('rooms.media returned no file');
					}
					const content = getContent ? await getContent(response.file._id, response.file.url) : undefined;
					const confirmResponse = await fetch(`${server}/api/v1/rooms.mediaConfirm/${rid}/${response.file._id}`, {
						method: 'POST',
						headers: { ...headers, 'Content-Type': 'application/json' },
						body: JSON.stringify({
							msg: (content ? '' : file.msg) || undefined,
							tmid: tmid || undefined,
							description: file.description || undefined,
							t: content ? 'e2e' : undefined,
							content
						})
					});
					if (!confirmResponse.ok) {
						throw new Error(`rooms.mediaConfirm failed with status ${confirmResponse.status}`);
					}
					const confirmed: { message?: { _id: string } } = await confirmResponse.json();
					return confirmed.message?._id;
				}
			};
		}
	});
}
