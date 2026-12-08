import { type IShareAttachment } from '~/definitions/IAttachment';
import { type IUser } from '~/definitions/IUser';
import { closeUnclosedCodeBlock } from '../helpers/closeUnclosedCodeBlock';
import { sendFileMessage } from './index';

export const sendAttachments = ({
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
}): Promise<void[]> =>
	Promise.all(
		attachments.map((attachment, index) => {
			const { filename: name, mime: type, description, altText, size, path, canUpload, height, width } = attachment;

			if (!canUpload) {
				return Promise.resolve();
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
