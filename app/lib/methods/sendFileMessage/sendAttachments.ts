import { type IShareAttachment } from '~/definitions/IAttachment';
import { type IUser } from '~/definitions/IUser';
import { closeUnclosedCodeBlock } from '../helpers/closeUnclosedCodeBlock';
import log from '../helpers/log';
import { sendFileMessage } from './index';
import { UploadNotSavedError } from './utils';

const ROTATED_ORIENTATIONS = ['5', '6', '7', '8'];

export const sendAttachments = async ({
	attachments,
	rid,
	tmid,
	server,
	user,
	altTextSupported,
	getMsg
}: {
	attachments: IShareAttachment[];
	rid: string;
	tmid: string | undefined;
	server: string;
	user: Partial<Pick<IUser, 'id' | 'token'>>;
	altTextSupported: boolean;
	getMsg: (attachment: IShareAttachment, index: number) => string | undefined;
}): Promise<IShareAttachment[]> => {
	const results = await Promise.allSettled(
		attachments.map((attachment, index) => {
			const { filename: name, mime: type, description, altText, size, path, canUpload, exif } = attachment;
			let { height, width } = attachment;

			if (!canUpload) {
				return Promise.resolve();
			}

			if (exif?.Orientation && ROTATED_ORIENTATIONS.includes(exif.Orientation)) {
				[width, height] = [height, width];
			}

			const msg = getMsg(attachment, index);

			return sendFileMessage(
				rid,
				{
					rid,
					name,
					description: altTextSupported ? altText : description,
					size,
					type,
					path,
					msg: msg && closeUnclosedCodeBlock(msg),
					height,
					width
				},
				tmid,
				server,
				user
			);
		})
	);
	return attachments.filter((_, index) => {
		const result = results[index];
		if (result.status === 'fulfilled') {
			return false;
		}
		const unsaved = result.reason instanceof UploadNotSavedError;
		log(unsaved ? result.reason.originalError : result.reason);
		return unsaved;
	});
};
