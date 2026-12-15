import { Text, View } from 'react-native';

import styles from '../styles';
import ThreadDetails from '~/containers/ThreadDetails';
import I18n from '~/i18n';
import { isLightTheme } from '~/lib/constants/colors';
import { useTheme } from '~/theme';
import MessageActionTouchable from './Touchable/MessageActionTouchable';
import { useMessageItem, useMessageText, useReplies, useThreadBadgeColor, useThreadData } from '../stores/MessageStore';
import { useIsThreadRoom, useMessageUser, useOnThreadPress, useToggleFollowThread } from '../stores/MessageRoomStore';

const Thread = () => {
	const { theme, colors } = useTheme();
	const item = useMessageItem();
	const isThreadRoom = useIsThreadRoom();
	const threadBadgeColor = useThreadBadgeColor();
	const onThreadPress = useOnThreadPress();
	const toggleFollowThread = useToggleFollowThread();
	const user = useMessageUser();
	const replies = useReplies();
	const { tcount, tlm, id } = useThreadData();
	const { messageText } = useMessageText();

	const backgroundColor = threadBadgeColor ? colors.badgeBackgroundLevel2 : colors.buttonBackgroundSecondaryDefault;
	const textColor = threadBadgeColor || !isLightTheme(theme) ? colors.fontWhite : colors.fontPureBlack;

	if (!tlm || isThreadRoom || tcount === null) {
		return null;
	}

	return (
		<View style={styles.buttonContainer}>
			<MessageActionTouchable
				onPress={() => onThreadPress?.(item)}
				accessibilityRole='button'
				accessibilityLabel={I18n.t('View_Thread')}
				style={[styles.button, { backgroundColor }]}
				testID={`message-thread-button-${messageText}`}>
				<Text style={[styles.buttonText, { color: textColor }]}>{I18n.t('View_Thread')}</Text>
			</MessageActionTouchable>
			<ThreadDetails
				item={{
					tcount,
					replies,
					id
				}}
				user={{ id: user?.id ?? '' }}
				badgeColor={threadBadgeColor}
				toggleFollowThread={toggleFollowThread}
				style={styles.threadDetails}
			/>
		</View>
	);
};

export default Thread;
