import Clipboard from '@react-native-clipboard/clipboard';

import I18n from '~/i18n';
import openLink from '~/lib/methods/helpers/openLink';
import { showToast } from '~/lib/methods/helpers/showToast';
import { useTheme } from '~/theme';

export const useLinkPressHandlers = (url?: string) => {
	const { theme } = useTheme();

	const onPress = () => {
		if (url) {
			openLink(url, theme);
		}
	};

	const onLongPress = () => {
		if (!url) {
			return;
		}
		Clipboard.setString(url);
		showToast(I18n.t('Copied_to_clipboard'), 'success');
	};

	return { onPress, onLongPress };
};
