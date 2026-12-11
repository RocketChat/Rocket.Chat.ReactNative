import type Model from '@nozbe/watermelondb/Model';

export interface IUpload {
	id?: string;
	rid?: string;
	path: string;
	name?: string;
	tmid?: string;
	description?: string;
	size: number;
	type?: string;
	store?: string;
	progress?: number;
	error?: boolean;
	ts?: Date;
	subscription?: { id: string };
	msg?: string;
	width?: number;
	height?: number;
	fileId?: string | null;
	cachedFileUri?: string | null;
}

export type TUploadModel = IUpload &
	Model & {
		asPlain: () => IUpload;
	};

export type TSendFileMessageFileInfo = Pick<
	IUpload,
	'rid' | 'path' | 'name' | 'tmid' | 'description' | 'size' | 'type' | 'msg' | 'width' | 'height'
>;
