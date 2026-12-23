import { useLayoutEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { type RouteProp, StackActions, useNavigation, useRoute } from '@react-navigation/native';

import { getPermalinkMessage } from '~/lib/methods/getPermalinks';
import KeyboardView from '~/containers/KeyboardView';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import I18n from '~/i18n';
import { headerLeftCloseModal, headerRightActions } from '~/lib/methods/helpers/navigation/headerActions';
import { useTheme } from '~/theme';
import { getUserSelector } from '~/selectors/login';
import SafeAreaView from '~/containers/SafeAreaView';
import styles from './styles';
import SelectPersonOrChannel from './SelectPersonOrChannel';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { type NewMessageStackParamList } from '~/stacks/types';
import { postMessage } from '~/lib/services/restApi';
import MessagePreview from '~/containers/message/components/Preview';
import { type IItemData } from '~/containers/UIKit/MultiSelect';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import EventEmitter from '~/lib/methods/helpers/events';
import log from '~/lib/methods/helpers/log';
import { LISTENER } from '~/containers/Toast';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';

const forwardMessage = async (message: TAnyMessageModel, rooms: IItemData[]): Promise<IItemData[]> => {
	try {
		const permalink = await getPermalinkMessage(message);
		const results = await Promise.allSettled(rooms.map(room => postMessage(room.value, `[ ](${permalink})\n`)));
		return rooms.filter((_, index) => {
			const result = results[index];
			if (result.status === 'rejected') {
				log(result.reason);
				return true;
			}
			return false;
		});
	} catch (e) {
		log(e);
		return rooms;
	}
};

const ForwardMessageView = () => {
	const [selectedRooms, setSelectedRooms] = useState<IItemData[]>([]);
	const [sending, setSending] = useState(false);
	const navigation = useNavigation();
	const { colors } = useTheme();

	const {
		params: { message }
	} = useRoute<RouteProp<NewMessageStackParamList, 'ForwardMessageView'>>();

	const { blockUnauthenticatedAccess, server, serverVersion, user } = useAppSelector(state => ({
		user: getUserSelector(state),
		server: state.server.server,
		blockUnauthenticatedAccess: !!state.settings.Accounts_AvatarBlockUnauthenticatedAccess,
		serverVersion: state.server.version as string
	}));

	useLayoutEffect(() => {
		const handlePostMessage = async () => {
			setSending(true);
			const failedRooms = await forwardMessage(message, selectedRooms);
			if (!failedRooms.length) {
				EventEmitter.emit(LISTENER, { message: I18n.t('Message_has_been_shared') });
				navigation.dispatch(StackActions.pop());
				return;
			}
			setSelectedRooms(failedRooms);
			setSending(false);
			Alert.alert(
				I18n.t('Oops'),
				I18n.t('Could_not_forward_message_to_rooms', { rooms: failedRooms.map(room => room.text.text).join(', ') })
			);
		};

		const isSendButtonEnabled = selectedRooms.length && !sending;
		navigation.setOptions({
			title: I18n.t('Forward_message'),
			...headerRightActions([
				{
					label: I18n.t('Send'),
					disabled: !isSendButtonEnabled,
					onPress: handlePostMessage,
					testID: 'forward-message-view-send'
				}
			]),
			...headerLeftCloseModal(navigation)
		});
	}, [selectedRooms, message, navigation, sending]);

	return (
		<KeyboardView backgroundColor={screenBackgroundColor(colors, 'surfaceHover')}>
			<SafeAreaView testID='forward-message-view' style={styles.container}>
				<ScrollView contentInsetAdjustmentBehavior={nativeHeaderContentInset} {...scrollPersistTaps}>
					<SelectPersonOrChannel
						server={server}
						userId={user.id}
						token={user.token}
						selectedRooms={selectedRooms}
						onRoomSelect={setSelectedRooms}
						disabled={sending}
						blockUnauthenticatedAccess={blockUnauthenticatedAccess}
						serverVersion={serverVersion}
					/>
					<View pointerEvents='none' style={[styles.messageContainer, { backgroundColor: colors.surfaceRoom }]}>
						<MessagePreview message={message} />
					</View>
				</ScrollView>
			</SafeAreaView>
		</KeyboardView>
	);
};

export default ForwardMessageView;
