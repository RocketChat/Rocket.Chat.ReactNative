import { type IAttachment } from '~/definitions/IAttachment';
import { type IUserMessage, type TAnyMessageModel } from '~/definitions/IMessage';
import { type IUpload } from '~/definitions/IUpload';
import { messagesStatus } from '~/lib/constants/messagesStatus';
import { getMediaTypeFromMimeType } from '~/lib/methods/helpers/getMediaTypeFromMimeType';
import { toFileUri } from '~/lib/methods/helpers/formatAttachmentUrl';

const APP_START_TIME = new Date();

const toAttachment = (upload: IUpload): IAttachment => {
	const uri = toFileUri(upload.path);
	const base: IAttachment = {
		title: upload.name,
		description: upload.description,
		size: upload.size,
		...(upload.cachedFileUri ? { title_link: upload.cachedFileUri } : {})
	};

	switch (getMediaTypeFromMimeType(upload.type)) {
		case 'image':
			return {
				...base,
				image_url: uri,
				image_type: upload.type,
				image_size: upload.size,
				...(upload.width && upload.height ? { image_dimensions: { width: upload.width, height: upload.height } } : {})
			};
		case 'video':
			return { ...base, video_url: uri, video_type: upload.type, video_size: upload.size };
		case 'audio':
			return { ...base, audio_url: uri, audio_type: upload.type, audio_size: upload.size };
		default:
			return { ...base, type: 'file', title_link: uri };
	}
};

export const uploadToTempMessage = (upload: IUpload & { id: string }, author: IUserMessage): TAnyMessageModel =>
	({
		id: upload.id,
		_id: upload.id,
		rid: upload.subscription?.id ?? upload.rid,
		tmid: upload.tmid,
		msg: upload.msg,
		ts: upload.ts ?? APP_START_TIME,
		u: author,
		status: messagesStatus.TEMP,
		unread: true,
		attachments: [toAttachment(upload)],
		...(upload.fileId ? { file: { _id: upload.fileId } } : {})
	}) as unknown as TAnyMessageModel;
