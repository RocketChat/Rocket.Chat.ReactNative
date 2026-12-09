import { Alert } from 'react-native';

import { type IShareAttachment } from '~/definitions/IAttachment';
import I18n from '~/i18n';

export const alertRefusedAttachment = (attachments: IShareAttachment[]): boolean => {
	const refusedAttachment = attachments.find(({ canUpload }) => !canUpload);
	if (!refusedAttachment) {
		return false;
	}
	Alert.alert(I18n.t('FileUpload_Error'), I18n.t(refusedAttachment.error));
	return true;
};
