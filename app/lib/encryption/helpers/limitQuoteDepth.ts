import { type IAttachment } from '~/definitions/IAttachment';

export const limitQuoteDepth = (attachments: IAttachment[] | undefined, depth: number): IAttachment[] | undefined =>
	attachments
		?.filter(attachment => depth > 0 || !attachment.message_link)
		.map(attachment => ({ ...attachment, attachments: limitQuoteDepth(attachment.attachments, depth - 1) }));
