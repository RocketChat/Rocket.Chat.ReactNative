import Markdown from '~/containers/markdown';
import { useMarkdownData, useOnLinkPress } from '~/containers/message/stores/MessageStore';
import { useMessageUser, useNavToRoomInfo, useShowRealName } from '~/containers/message/stores/MessageRoomStore';
import ContentWrapper from './ContentWrapper';

const MarkdownContent = () => {
	const useRealName = useShowRealName();
	const user = useMessageUser();
	const onLinkPress = useOnLinkPress();
	const navToRoomInfo = useNavToRoomInfo();
	const { msg, md, mentions, channels } = useMarkdownData();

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
