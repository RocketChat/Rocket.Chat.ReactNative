import { useTheme, View } from '@tamagui/core';

import { BUTTON_HIT_SLOP, formatMessageCount } from '../utils';
import I18n from '~/i18n';
import { CustomIcon } from '~/containers/CustomIcon';
import { DISCUSSION } from '../constants';
import { formatDateThreads } from '~/lib/methods/helpers/room';
import { AppText } from '~/theme/tamagui/primitives';
import { useDiscussion, useMessageField, useMessageText } from '../stores/MessageStore';
import { useOnDiscussionPress } from '../stores/MessageRoomStore';
import { ActionButton, ActionButtonContent, ActionButtonRow, ActionButtonText } from './ActionButton';
import { TimeText } from './Time';

const Discussion = () => {
	const theme = useTheme();
	const drid = useMessageField(item => item.drid);
	const { dcount, dlm } = useDiscussion();
	const { messageText } = useMessageText();
	let time;
	if (dlm) {
		time = formatDateThreads(dlm);
	}
	const buttonText = formatMessageCount(dcount, DISCUSSION);
	const onDiscussionPress = useOnDiscussionPress();
	return (
		<View gap='x4'>
			<AppText textSize='lg' fontStyle='italic' color='fontSecondaryInfo'>
				{I18n.t('Started_discussion')}
			</AppText>
			<AppText textSize='lg'>{messageText}</AppText>
			<ActionButtonRow gap='x8'>
				<ActionButton onPress={() => onDiscussionPress?.(drid)} hitSlop={BUTTON_HIT_SLOP}>
					<ActionButtonContent>
						<CustomIcon name='discussions' size={16} color={theme.fontWhite.val} />
						<ActionButtonText>{buttonText}</ActionButtonText>
					</ActionButtonContent>
				</ActionButton>
				<TimeText>{time}</TimeText>
			</ActionButtonRow>
		</View>
	);
};

export default Discussion;
