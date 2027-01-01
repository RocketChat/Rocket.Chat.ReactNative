import { type TAttachmentEncryption } from '~/definitions/IAttachment';
import { type IMessage } from '~/definitions/IMessage';
import { type TSendFileMessageFileInfo } from '~/definitions/IUpload';

export type TGetContentResult = {
	algorithm: 'rc.v1.aes-sha2' | 'rc.v2.aes-sha2';
	ciphertext: string;
};

export type TGetContent = (_id: string, fileUrl: string) => Promise<TGetContentResult>;

export type TEncryptFileResult = Promise<{
	file: TSendFileMessageFileInfo;
	getContent?: TGetContent;
	fileContent?: TGetContentResult;
}>;

export type TEncryptFile = (rid: string, file: TSendFileMessageFileInfo) => TEncryptFileResult;

export type TDecryptFile = (
	messageId: string,
	path: string,
	encryption: TAttachmentEncryption,
	originalChecksum: string
) => Promise<string | null>;

export type TFindOlderMessage = (messageId: string) => Promise<IMessage> | undefined;

export interface IDecryptionFileQueue {
	params: Parameters<TDecryptFile>;
	resolve: (value: string | null | PromiseLike<string | null>) => void;
	reject: (reason?: any) => void;
}

export interface IEncryption {
	privateKey: string | null;
	publicKey: string | null;
	readonly sessionGeneration: number;
	getRoomLifetime: (rid: string) => Readonly<{ active: boolean }>;
	deleteRoomInstance: (rid: string) => void;
}
