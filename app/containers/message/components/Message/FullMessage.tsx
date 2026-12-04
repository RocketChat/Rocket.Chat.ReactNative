import { Row } from '~/theme/tamagui/primitives';
import MessageAvatar from '../MessageAvatar';
import MessageAccessibleIndex from '../MessageAccessibleIndex';
import RightIcons from '../RightIcons';
import { Layout } from '../Layout';
import { useMessageField, useMessageGrouping } from '~/containers/message/stores/MessageStore';
import { MessageContainer, MessageContent } from './MessageFrame';

const FullMessage = ({ isPreview }: { isPreview?: boolean }) => {
	const isHeader = useMessageGrouping();
	const id = useMessageField(item => item.id);

	return (
		<MessageContainer testID={`message-${id}`}>
			<MessageAccessibleIndex>
				<Row>
					<MessageAvatar />
					<MessageContent>
						<Layout isPreview={isPreview} isHeader={isHeader} />
					</MessageContent>
					{!isHeader ? <RightIcons /> : null}
				</Row>
			</MessageAccessibleIndex>
		</MessageContainer>
	);
};

export default FullMessage;
