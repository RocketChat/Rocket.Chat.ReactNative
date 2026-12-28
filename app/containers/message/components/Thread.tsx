import { Text, View } from 'react-native';

import styles from '../styles';
import ThreadDetails from '~/containers/ThreadDetails';
import I18n from '~/i18n';
import { useTheme } from '~/theme';
import MessageActionTouchable from './Touchable/MessageActionTouchable';
import { useMessageItem, useMessageText, useReplies, useThreadBadgeColor, useThreadData } from '../stores/MessageStore';
import { useIsThreadRoom, useMessageUser, useOnThreadPress, useToggleFollowThread } from '../stores/MessageRoomStore';

const Thread = () => {
	const isThreadRoom = useIsThreadRoom();
	const { tcount, tlm, id } = useThreadData();
	if (!tlm || isThreadRoom || tcount === null) return null;
	return <ThreadButton tcount={tcount} id={id} />;
};

const ThreadButton = ({ tcount, id }: Pick<ReturnType<typeof useThreadData>, 'tcount' | 'id'>) => {
	const { theme, colors } = useTheme();
	const item = useMessageItem();
	const threadBadgeColor = useThreadBadgeColor();
	const onThreadPress = useOnThreadPress();
	const toggleFollowThread = useToggleFollowThread();
	const user = useMessageUser();
	const replies = useReplies();
	const { messageText } = useMessageText();

	const backgroundColor = threadBadgeColor ? colors.badgeBackgroundLevel2 : colors.buttonBackgroundSecondaryDefault;
	const textColor = threadBadgeColor || theme !== 'light' ? colors.fontWhite : colors.fontPureBlack;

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
