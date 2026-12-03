import { Text } from 'react-native';

import { getInfoMessage, messageHaveAuthorName } from '~/containers/message/utils';
import { type MessageTypesValues } from '~/definitions/IMessage';
import { useInfoData, useMessageAuthor, useMessageText } from '~/containers/message/stores/MessageStore';
import User from '../User';
import InfoText from './InfoText';

const InfoContent = () => {
	const { t: type, comment } = useInfoData();
	const { u: author, role } = useMessageAuthor();
	const { messageText } = useMessageText();

	const infoMessage = getInfoMessage({ type, role, msg: messageText, author, comment });

	const renderMessageContent = <InfoText accessibilityLabel={infoMessage}>{infoMessage}</InfoText>;

	if (messageHaveAuthorName(type as MessageTypesValues)) {
		return (
			<Text>
				<User /> {renderMessageContent}
			</Text>
		);
	}

	return renderMessageContent;
};

export default InfoContent;
