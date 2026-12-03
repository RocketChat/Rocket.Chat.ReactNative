import { useTheme } from '@tamagui/core';

import { BUTTON_HIT_SLOP } from '../utils';
import I18n from '~/i18n';
import { CustomIcon } from '~/containers/CustomIcon';
import { useHandleEnterCall } from '../stores/MessageRoomStore';
import { ActionButton, ActionButtonContent, ActionButtonRow, ActionButtonText } from './ActionButton';

const CallButton = () => {
	const handleEnterCall = useHandleEnterCall();
	const theme = useTheme();
	return (
		<ActionButtonRow>
			<ActionButton onPress={handleEnterCall} hitSlop={BUTTON_HIT_SLOP}>
				<ActionButtonContent>
					<CustomIcon name='video' size={16} color={theme.fontWhite.val} />
					<ActionButtonText>{I18n.t('Click_to_join')}</ActionButtonText>
				</ActionButtonContent>
			</ActionButton>
		</ActionButtonRow>
	);
};

export default CallButton;
