import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { type IUser } from '~/definitions/IUser';
import { type TSendFileMessageFileInfo } from '~/definitions/IUpload';
import { type TRoomsUploadResponse } from '~/definitions/rest/v1/rooms';
import { copyFileToCacheDirectoryIfNeeded } from './utils';
import { performUpload } from './performUpload';
import { type IFormData } from '../helpers/fileUpload/definitions';

export async function sendFileMessage(
	rid: string,
	fileInfo: TSendFileMessageFileInfo,
	tmid: string | undefined,
	server: string,
	user: Partial<Pick<IUser, 'id' | 'token'>>,
	isForceTryAgain?: boolean
): Promise<void> {
	fileInfo.rid = rid;
	await performUpload<TRoomsUploadResponse>({
		rid,
		fileInfo,
		tmid,
		isForceTryAgain,
		prepareRequest: async () => {
			const fileUri = await copyFileToCacheDirectoryIfNeeded(fileInfo.path, fileInfo.name);

			const formData: IFormData[] = [
				{
					name: 'file',
					type: fileInfo.type,
					filename: fileInfo.name || 'fileMessage',
					uri: fileUri
				}
			];
			if (fileInfo.description) {
				formData.push({ name: 'description', data: fileInfo.description });
			}
			if (fileInfo.msg) {
				formData.push({ name: 'msg', data: fileInfo.msg });
			}
			if (tmid) {
				formData.push({ name: 'tmid', data: tmid });
			}

			return {
				url: `${server}/api/v1/rooms.upload/${rid}`,
				headers: {
					...RocketChatSettings.customHeaders,
					'Content-Type': 'multipart/form-data',
					'X-Auth-Token': user.token,
					'X-User-Id': user.id
				},
				formData,
				confirm: response => Promise.resolve(response.message?._id)
			};
		}
	});
}
