import I18n from '~/i18n';
import { useMessageText } from '~/containers/message/stores/MessageStore';
import ContentWrapper from './ContentWrapper';
import InfoText from './InfoText';

const IgnoredContent = () => {
	const { messageText } = useMessageText();

	return (
		<ContentWrapper>
			<InfoText testID={`message-ignored-${messageText}`}>{I18n.t('Message_Ignored')}</InfoText>
		</ContentWrapper>
	);
};

export default IgnoredContent;
