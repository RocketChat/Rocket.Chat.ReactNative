import { useTheme } from '@tamagui/core';

import { CustomIcon } from '~/containers/CustomIcon';
import { BUTTON_HIT_SLOP } from '../utils';
import I18n from '~/i18n';
import { useIsOwnMessage, useMessageItem } from '../stores/MessageStore';
import { useBroadcast, useReplyBroadcast } from '../stores/MessageRoomStore';
import { ActionButton, ActionButtonContent, ActionButtonRow, ActionButtonText } from './ActionButton';

const Broadcast = () => {
	const item = useMessageItem();
	const replyBroadcast = useReplyBroadcast();
	const broadcast = useBroadcast();
	const theme = useTheme();
	const isOwn = useIsOwnMessage();

	if (broadcast && !isOwn) {
		return (
			<ActionButtonRow>
				<ActionButton onPress={() => replyBroadcast?.(item)} hitSlop={BUTTON_HIT_SLOP} testID='message-broadcast-reply'>
					<ActionButtonContent>
						<CustomIcon name='arrow-back' size={20} color={theme.fontWhite.val} />
						<ActionButtonText>{I18n.t('Reply')}</ActionButtonText>
					</ActionButtonContent>
				</ActionButton>
			</ActionButtonRow>
		);
	}
	return null;
};

export default Broadcast;
