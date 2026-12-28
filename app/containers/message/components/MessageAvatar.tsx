import { type ReactElement } from 'react';
import { View } from 'react-native';

import Avatar from '~/containers/Avatar';
import styles from '../styles';
import { type IMessageAvatar } from '../interfaces';
import { SubscriptionType } from '~/definitions/ISubscription';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { useAvatar, useMessageField, useMessageGrouping } from '../stores/MessageStore';
import { useMessageUser, useNavToRoomInfo } from '../stores/MessageRoomStore';
import { useA11yGate } from '../stores/A11yGate';

const AVATAR_BASE_SIZE = 36;

export const AvatarContainer = ({ children }: { children?: ReactElement | null }) => {
	const { fontScaleLimited } = useResponsiveLayout();
	const width = AVATAR_BASE_SIZE * fontScaleLimited;
	return <View style={{ width, alignItems: 'flex-end' }}>{children}</View>;
};

const MessageAvatar = ({ small }: IMessageAvatar) => {
	const user = useMessageUser();
	const navToRoomInfo = useNavToRoomInfo();
	const { fontScaleLimited } = useResponsiveLayout();
	const { avatar, emoji } = useAvatar();
	const author = useMessageField(item => item.u);
	const isHeader = useMessageGrouping();
	const keyboardNavigation = useA11yGate();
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
					keyboardFocusable={keyboardNavigation}
					avatar={avatar}
					emoji={emoji}
				/>
			</AvatarContainer>
		);
	}
	return <AvatarContainer />;
};

export default MessageAvatar;
