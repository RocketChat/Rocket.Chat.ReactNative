import { type Root } from '@rocket.chat/message-parser';

import Markdown from '~/containers/markdown';
import { useMessageUser, useNavToRoomInfo } from '~/containers/message/stores/MessageRoomStore';
import { useContentData } from '~/containers/message/stores/MessageStore';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { isDiscussionRoomName } from '~/lib/methods/helpers/discussionMentions';
import { getMessageIdFromLink } from '~/lib/methods/helpers/getMessageIdFromLink';

interface IAttachmentText {
	text: string;
	md?: Root;
	messageLink?: string;
}

const AttachmentText = ({ text, md, messageLink }: IAttachmentText) => {
	const user = useMessageUser();
	const { channels: messageChannels } = useContentData();
	const messageDiscussions = messageChannels?.filter(({ name }) => isDiscussionRoomName(name));
	const navToRoomInfo = useNavToRoomInfo();
	const channels = useDiscussionChannels({
		text,
		channels: messageLink ? undefined : messageDiscussions,
		messageId: getMessageIdFromLink(messageLink)
	});

	return <Markdown msg={text} md={md} username={user?.username} channels={channels} navToRoomInfo={navToRoomInfo} />;
};

export default AttachmentText;
