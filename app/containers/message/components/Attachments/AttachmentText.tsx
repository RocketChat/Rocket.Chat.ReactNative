import Markdown from '~/containers/markdown';
import { useMessageUser, useNavToRoomInfo } from '~/containers/message/stores/MessageRoomStore';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { getMessageIdFromLink } from '~/lib/methods/helpers/getMessageIdFromLink';

interface IAttachmentText {
	text: string;
	messageLink?: string;
}

const AttachmentText = ({ text, messageLink }: IAttachmentText) => {
	const user = useMessageUser();
	const navToRoomInfo = useNavToRoomInfo();
	const channels = useDiscussionChannels({ text, messageId: getMessageIdFromLink(messageLink) });

	return <Markdown msg={text} username={user?.username} channels={channels} navToRoomInfo={navToRoomInfo} />;
};

export default AttachmentText;
