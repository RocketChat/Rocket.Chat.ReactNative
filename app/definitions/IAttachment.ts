import { type Root } from '@rocket.chat/message-parser';

import { type IUser } from './IUser';
import { type E2EType, type IAttachmentTranslations, type EncryptedContent } from './IMessage';

export type TAttachmentEncryption = {
	iv: string;
	key: any; // JsonWebKey
};

export interface IAttachment {
	ts?: string | Date;
	title?: string;
	type?: string;
	size?: number;
	// For server >= 8.4 this field is also used as the image alt text
	description?: string;
	descriptionMd?: Root;
	/** Alt text when provided separately from `description` (e.g. some API payloads). */
	altText?: string;
	title_link?: string;
	image_url?: string;
	image_type?: string;
	image_size?: number;
	image_dimensions?: { width?: number; height?: number };
	image_preview?: string;
	video_url?: string;
	video_type?: string;
	video_size?: number;
	audio_url?: string;
	audio_type?: string;
	audio_size?: number;
	title_link_download?: boolean;
	attachments?: IAttachment[];
	fields?: IAttachment[];
	author_name?: string;
	author_icon?: string;
	actions?: { type: string; msg: string; text: string }[];
	message_link?: string;
	text?: string;
	short?: boolean;
	value?: string;
	author_link?: string;
	color?: string;
	thumb_url?: string;
	collapsed?: boolean;
	translations?: IAttachmentTranslations;
	e2e?: E2EType;
	encryption?: TAttachmentEncryption;
	format?: string;
	hashes?: {
		sha256: string;
	};
}

export interface IServerAttachment {
	_id: string;
	name: string;
	size: number;
	type: string;
	rid: string;
	userId: string;
	AmazonS3: { path: string };
	store: string;
	identify: {
		format: string;
		size: {
			width: number;
			height: number;
		};
	};
	complete: boolean;
	etag: string;
	path: string;
	progress: boolean;
	token: string;
	uploadedAt: string | Date;
	uploading: boolean;
	url: string;
	user: Pick<IUser, '_id' | 'username' | 'name'>;
	content?: EncryptedContent;
}

export interface IMessageEditAttachment {
	description: string;
	fileId?: string;
	filename?: string;
}

export interface IShareAttachment {
	filename: string;
	description?: string;
	altText?: string;
	size: number;
	mime?: string;
	path: string;
	canUpload?: boolean;
	error?: any;
	width?: number;
	height?: number;
	exif?: {
		Orientation: string;
	};
	base64?: string | null;
	fileId?: string;
}
