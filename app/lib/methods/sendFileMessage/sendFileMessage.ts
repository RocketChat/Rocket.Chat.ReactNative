import { type IUser } from '~/definitions/IUser';
import { type TSendFileMessageFileInfo } from '~/definitions/IUpload';
import { type TRoomsUploadResponse } from '~/definitions/rest/v1/rooms';
import { copyFileToCacheDirectoryIfNeeded } from '../helpers/copyFileToCacheDirectoryIfNeeded';
import { performUpload } from './performUpload';
import { type IFormData } from '../helpers/fileUpload/definitions';

export async function sendFileMessage(
	rid: string,
	fileInfo: TSendFileMessageFileInfo,
	tmid: string | undefined,
	server: string,
	user: Partial<Pick<IUser, 'id' | 'token'>>,
	isRetry?: boolean
): Promise<void> {
	fileInfo.rid = rid;
	await performUpload<TRoomsUploadResponse>({
		rid,
		fileInfo,
		tmid,
		server,
		user,
		isRetry,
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
				formData,
				getUploadedFile: ({ message }) => (message?.file ? { _id: message.file._id } : undefined),
				seedsMediaCache: false,
				confirm: () => Promise.resolve()
			};
		}
	});
}
