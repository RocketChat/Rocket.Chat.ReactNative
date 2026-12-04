import { useTheme } from '@tamagui/core';

import { CustomIcon } from '~/containers/CustomIcon';
import { useMessageField } from '~/containers/message/stores/MessageStore';
import { useIsReadReceiptEnabled } from '~/containers/message/stores/MessageRoomStore';
import { RightIconSlot } from './RightIconSlot';

const ReadReceipt = () => {
	const theme = useTheme();
	const unread = useMessageField(item => item.unread);
	const isReadReceiptEnabled = useIsReadReceiptEnabled();
	const isUnread = unread || unread === null;
	const iconName = isUnread ? 'check-single' : 'check-double';
	const iconColor = isUnread ? theme.fontAnnotation.val : theme.fontInfo.val;
	const marginTop = -5;

	if (isReadReceiptEnabled) {
		return (
			<RightIconSlot>
				<CustomIcon
					name={iconName}
					color={iconColor}
					size={25}
					style={{ marginTop }}
					testID={isUnread ? 'read-receipt-unread' : 'read-receipt-read'}
				/>
			</RightIconSlot>
		);
	}
	return null;
};

export default ReadReceipt;
