import I18n from '~/i18n';
import ContentWrapper from './ContentWrapper';
import InfoText from './InfoText';

const EncryptedContent = () => (
	<ContentWrapper>
		<InfoText accessibilityLabel={I18n.t('E2E_Key_Error')} testID='message-encrypted'>
			{I18n.t('E2E_Key_Error')}
		</InfoText>
	</ContentWrapper>
);

export default EncryptedContent;
