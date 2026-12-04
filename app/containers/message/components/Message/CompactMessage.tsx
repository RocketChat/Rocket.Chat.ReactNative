import { View } from 'react-native';

import { Row } from '~/theme/tamagui/primitives';
import RepliedThread from '../RepliedThread';
import MessageAvatar from '../MessageAvatar';
import MessageAccessibleIndex from '../MessageAccessibleIndex';
import Content from '../Content';
import Attachments from '../Attachments';
import {
	useContentData,
	useIsInfoMessage,
	useMessageGrouping,
	useThreadPosition
} from '~/containers/message/stores/MessageStore';
import { MessageContainer, MessageContent } from './MessageFrame';

const CompactMessage = () => {
	const isHeader = useMessageGrouping();
	const { isThreadReply } = useThreadPosition();
	const isInfo = useIsInfoMessage();
	const { t: type, attachments } = useContentData();

	const thread = isThreadReply ? <RepliedThread isHeader={isHeader} /> : null;

	return (
		<MessageContainer marginTop='x4'>
			{thread}
			<Row alignItems={isInfo ? 'center' : undefined}>
				<MessageAvatar small />
				<MessageAccessibleIndex style={{ flex: 1 }}>
					<MessageContent>
						<Content />
						{isInfo && type === 'message_pinned' ? (
							<View pointerEvents='none'>
								<Attachments attachments={attachments} />
							</View>
						) : null}
					</MessageContent>
				</MessageAccessibleIndex>
			</Row>
		</MessageContainer>
	);
};

export default CompactMessage;
