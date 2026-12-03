import { type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import { styled, View } from '@tamagui/core';

import Avatar from '~/containers/Avatar';
import { type IMessageAvatar } from '../interfaces';
import { SubscriptionType } from '~/definitions/ISubscription';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { useAvatar, useMessageField, useMessageGrouping } from '../stores/MessageStore';
import { useMessageUser, useNavToRoomInfo } from '../stores/MessageRoomStore';

const AVATAR_BASE_SIZE = 36;

const styles = StyleSheet.create({
	avatar: {
		marginTop: 4
	}
});

const AvatarSlot = styled(View, {
	alignItems: 'flex-end'
});

export const AvatarContainer = ({ children }: { children?: ReactElement | null }) => {
	const { fontScaleLimited } = useResponsiveLayout();
	const width = AVATAR_BASE_SIZE * fontScaleLimited;
	return <AvatarSlot style={{ width }}>{children}</AvatarSlot>;
};

const MessageAvatar = ({ small }: IMessageAvatar) => {
	const user = useMessageUser();
	const navToRoomInfo = useNavToRoomInfo();
	const { fontScaleLimited } = useResponsiveLayout();
	const { avatar, emoji } = useAvatar();
	const author = useMessageField(item => item.u);
	const isHeader = useMessageGrouping();
	const smallSize = 20 * fontScaleLimited;
	const normalSize = AVATAR_BASE_SIZE * fontScaleLimited;
	const size = small ? smallSize : normalSize;

	if (isHeader && author) {
		const onPress = () =>
			navToRoomInfo?.({
				t: SubscriptionType.DIRECT,
				rid: author._id,
				itsMe: author._id === user?.id
			});

		return (
			<AvatarContainer>
				<Avatar
					style={small ? undefined : styles.avatar}
					text={avatar ? '' : author.username}
					size={size}
					borderRadius={4}
					onPress={onPress}
					avatar={avatar}
					emoji={emoji}
				/>
			</AvatarContainer>
		);
	}
	return <AvatarContainer />;
};

export default MessageAvatar;
