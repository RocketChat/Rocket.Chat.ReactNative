import { type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { replaceDiscussionMentions } from '~/lib/methods/helpers/discussionMentions';
import { useA11yGate } from '../stores/A11yGate';
import { useContentData, useMessageText } from '../stores/MessageStore';
import { useAutoTranslate } from '../stores/MessageRoomStore';
import MessageA11yIndex from './MessageA11yIndex';

type MessageIndexProps = { style?: StyleProp<ViewStyle>; children: ReactNode };
const MessageAccessibleIndex = ({ style, children }: MessageIndexProps) => {
	const enabled = useA11yGate();
	if (!enabled) return style ? <View style={style}>{children}</View> : <>{children}</>;
	return <TranslatedMessageIndex style={style}>{children}</TranslatedMessageIndex>;
};

const TranslatedMessageIndex = ({ style, children }: MessageIndexProps) => {
	const { messageText, isTranslated } = useMessageText();
	const { channels: messageChannels } = useContentData();
	const channels = useDiscussionChannels({ text: messageText, channels: messageChannels });
	const { autoTranslateLanguage } = useAutoTranslate();

	return (
		<MessageA11yIndex
			accessible={isTranslated}
			accessibilityLabel={replaceDiscussionMentions(messageText || '', channels)}
			accessibilityLanguage={autoTranslateLanguage}
			index={2}
			style={style}>
			{children}
		</MessageA11yIndex>
	);
};

export default MessageAccessibleIndex;
