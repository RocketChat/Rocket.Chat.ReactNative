import { MarkdownPreview } from '~/containers/markdown';
import { useContentData } from '~/containers/message/stores/MessageStore';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import ContentWrapper from './ContentWrapper';
import { usePreviewMessage } from './useContentVariant';

const PreviewContent = () => {
	const previewMsg = usePreviewMessage();
	const { channels: messageChannels } = useContentData();
	const channels = useDiscussionChannels({ text: previewMsg, channels: messageChannels });

	if (!previewMsg) {
		return null;
	}

	return (
		<ContentWrapper>
			<MarkdownPreview testID={`message-preview-${previewMsg}`} msg={previewMsg} channels={channels} />
		</ContentWrapper>
	);
};

export default PreviewContent;
