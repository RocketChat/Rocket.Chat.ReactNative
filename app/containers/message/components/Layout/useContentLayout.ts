import { useAttachments } from '~/containers/message/stores/MessageStore';
import { useContentVariant } from '../Content/useContentVariant';
import { isContentAttachment, isQuoteAttachment } from '../Attachments/utils';

export const useContentLayout = (isHeader: boolean) => {
	const attachments = useAttachments();
	const variant = useContentVariant();
	const startsWithAttachment =
		isHeader &&
		!!attachments?.length &&
		(attachments.some(isQuoteAttachment) || (!variant && attachments.some(isContentAttachment)));
	return { attachments, variant, startsWithAttachment };
};
