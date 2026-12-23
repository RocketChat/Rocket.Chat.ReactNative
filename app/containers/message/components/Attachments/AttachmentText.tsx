import { type Root } from '@rocket.chat/message-parser';

import Markdown from '~/containers/markdown';
import { useMessageUser, useNavToRoomInfo } from '~/containers/message/stores/MessageRoomStore';
import { useMessageId } from '~/containers/message/stores/MessageStore';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { getMessageIdFromLink } from '~/lib/methods/helpers/getMessageIdFromLink';

interface IAttachmentText {
	text: string;
	md?: Root;
	messageLink?: string;
}

const AttachmentText = ({ text, md, messageLink }: IAttachmentText) => {
	const user = useMessageUser();
	const messageId = useMessageId();
	const navToRoomInfo = useNavToRoomInfo();
	const channels = useDiscussionChannels({ text, messageId: getMessageIdFromLink(messageLink) ?? messageId });

	return <Markdown msg={text} md={md} username={user?.username} channels={channels} navToRoomInfo={navToRoomInfo} />;
};

export default AttachmentText;
