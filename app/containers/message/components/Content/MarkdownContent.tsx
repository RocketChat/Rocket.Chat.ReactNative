import Markdown from '~/containers/markdown';
import { useSetting } from '~/lib/hooks/useSetting';
import { useMarkdownData, useOnLinkPress } from '~/containers/message/stores/MessageStore';
import { useMessageUser, useNavToRoomInfo } from '~/containers/message/stores/MessageRoomStore';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import ContentWrapper from './ContentWrapper';

const MarkdownContent = () => {
	const useRealName = useSetting('UI_Use_Real_Name') as boolean;
	const user = useMessageUser();
	const onLinkPress = useOnLinkPress();
	const navToRoomInfo = useNavToRoomInfo();
	const { msg, md, mentions, channels: messageChannels } = useMarkdownData();
	const channels = useDiscussionChannels({ text: msg, channels: messageChannels });

	return (
		<ContentWrapper>
			<Markdown
				msg={msg}
				md={md}
				username={user?.username ?? ''}
				channels={channels}
				mentions={mentions}
				navToRoomInfo={navToRoomInfo}
				useRealName={useRealName}
				onLinkPress={onLinkPress}
			/>
		</ContentWrapper>
	);
};

export default MarkdownContent;
