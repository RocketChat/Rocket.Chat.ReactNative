import { Pressable, StyleSheet, Text } from 'react-native';
import { styled, useTheme } from '@tamagui/core';

import { type MessageTypesValues } from '~/definitions/IMessage';
import { SubscriptionType } from '~/definitions/ISubscription';
import { AppText, Row } from '~/theme/tamagui/primitives';
import RightIcons from './RightIcons';
import { messageHaveAuthorName } from '../utils';
import MessageTime from './Time';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { useSetting } from '~/lib/hooks/useSetting';
import { useIsOwnMessage, useMessageAuthor, useMessageGrouping, useMessageHeaderMeta } from '../stores/MessageStore';
import { useNavToRoomInfo } from '../stores/MessageRoomStore';
import sharedStyles from '~/views/Styles';

const styles = StyleSheet.create({
	infoMessageAuthor: {
		fontSize: 16,
		...sharedStyles.textMedium
	}
});

const UserRow = styled(Row, {
	flex: 1,
	justifyContent: 'space-between',
	alignItems: 'center'
});

const TitlePressable = styled(Pressable, {
	flexShrink: 1,
	flexDirection: 'row',
	alignItems: 'center',
	gap: 'x4'
});

const User = () => {
	const theme = useTheme();
	const useRealName = useSetting('UI_Use_Real_Name') as boolean;
	const navToRoomInfo = useNavToRoomInfo();
	const { isLargeFontScale } = useResponsiveLayout();
	const isHeader = useMessageGrouping();
	const { u: author, alias } = useMessageAuthor();
	const { t: type } = useMessageHeaderMeta();
	const itsMe = useIsOwnMessage();

	if (isHeader) {
		const username = (useRealName && author?.name) || author?.username;
		const aliasUsername = alias ? (
			<AppText fontSize='md' color='fontSecondaryInfo'>
				{` @${username}`}
			</AppText>
		) : null;

		const onUserPress = () => {
			navToRoomInfo?.({
				t: SubscriptionType.DIRECT,
				rid: author?._id || '',
				itsMe
			});
		};

		const textContent = (
			<>
				{alias || username}
				{aliasUsername}
			</>
		);

		if (messageHaveAuthorName(type as MessageTypesValues)) {
			return (
				<Text style={[styles.infoMessageAuthor, { color: theme.fontTitlesLabels.val }]} onPress={onUserPress}>
					{textContent}
				</Text>
			);
		}

		return (
			<UserRow>
				<TitlePressable testID={`username-header-${username}`} onPress={onUserPress}>
					<AppText weight='semibold' fontSize='lg' lineHeight='22px' flexShrink={1} color='fontTitlesLabels' numberOfLines={1}>
						{textContent}
					</AppText>
					{isLargeFontScale ? null : <MessageTime />}
				</TitlePressable>
				<RightIcons />
			</UserRow>
		);
	}
	return null;
};

export default User;
