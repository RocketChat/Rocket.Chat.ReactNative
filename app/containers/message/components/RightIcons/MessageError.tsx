import { useTheme } from '@tamagui/core';

import { CustomIcon } from '~/containers/CustomIcon';
import { BUTTON_HIT_SLOP } from '~/containers/message/utils';
import { useMessageItem, useMessageStatus } from '~/containers/message/stores/MessageStore';
import { useErrorActionsShow } from '~/containers/message/stores/MessageRoomStore';
import { RightIconButton } from './RightIconSlot';

const MessageError = () => {
	const theme = useTheme();
	const item = useMessageItem();
	const errorActionsShow = useErrorActionsShow();
	const { hasError } = useMessageStatus();

	if (!hasError) {
		return null;
	}

	return (
		<RightIconButton testID={`message-error-${item.msg}`} onPress={() => errorActionsShow?.(item)} hitSlop={BUTTON_HIT_SLOP}>
			<CustomIcon name='warning' color={theme.buttonBackgroundDangerDefault.val} size={16} />
		</RightIconButton>
	);
};

export default MessageError;
