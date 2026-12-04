import { StyleSheet } from 'react-native';

import ThreadDetails from '~/containers/ThreadDetails';
import I18n from '~/i18n';
import { useTheme } from '~/theme';
import { useMessageItem, useMessageText, useReplies, useThreadBadgeColor, useThreadData } from '../stores/MessageStore';
import { useIsThreadRoom, useMessageUser, useOnThreadPress, useToggleFollowThread } from '../stores/MessageRoomStore';
import { ActionButton, ActionButtonRow, ActionButtonText } from './ActionButton';

const styles = StyleSheet.create({
	threadDetails: {
		flex: 1,
		marginLeft: 12
	}
});

const Thread = () => {
	const { theme } = useTheme();
	const item = useMessageItem();
	const isThreadRoom = useIsThreadRoom();
	const threadBadgeColor = useThreadBadgeColor();
	const onThreadPress = useOnThreadPress();
	const toggleFollowThread = useToggleFollowThread();
	const user = useMessageUser();
	const replies = useReplies();
	const { tcount, tlm, id } = useThreadData();
	const { messageText } = useMessageText();

	const backgroundColor = threadBadgeColor ? 'badgeBackgroundLevel2' : 'buttonBackgroundSecondaryDefault';
	const textColor = threadBadgeColor || theme !== 'light' ? 'fontWhite' : 'fontPureBlack';

	if (!tlm || isThreadRoom || tcount === null) {
		return null;
	}

	return (
		<ActionButtonRow>
			<ActionButton
				onPress={() => onThreadPress?.(item)}
				accessibilityRole='button'
				accessibilityLabel={I18n.t('View_Thread')}
				backgroundColor={backgroundColor}
				testID={`message-thread-button-${messageText}`}>
				<ActionButtonText color={textColor}>{I18n.t('View_Thread')}</ActionButtonText>
			</ActionButton>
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
		</ActionButtonRow>
	);
};

export default Thread;
