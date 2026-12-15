import { memo } from 'react';
import { AccessibilityInfo } from 'react-native';
import { runOnUISync } from 'react-native-worklets';

import { useActionSheet } from '../ActionSheet/Provider';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { isGroupChat } from '~/lib/methods/helpers/isGroupChat';
import { formatDate, formatDateAccessibility } from '~/lib/methods/helpers/room';
import { type IRoomItemContainerProps } from './interfaces';
import RoomItem from './RoomItem';
import { getRoomActionsOptions } from './getRoomActionsOptions';
import { isInviteSubscription } from '~/lib/methods/isInviteSubscription';
import { isExternalKeyboardConnected } from '~/lib/methods/helpers/externalInput';
import { useRoomSnapshot } from './hooks/useRoomSnapshot';
import { closeOpenSwipeItem } from './utils/openSwipeItem';
import MoveToCategorySheet from '../MoveToCategorySheet';
import { useIsCustomCategoriesAvailable } from '~/views/RoomsListView/hooks/useSidebarCategories';

const RoomItemContainer = memo(
	({
		item,
		id,
		onPress,
		onShowActions,
		width,
		isFocused,
		showLastMessage,
		username,
		useRealName,
		autoJoin,
		showAvatar,
		displayMode,
		getRoomTitle = () => 'title',
		getRoomAvatar = () => '',
		getIsRead = () => false,
		swipeEnabled = true,
		navigationSwipeEdgeWidth
	}: IRoomItemContainerProps) => {
		const room = useRoomSnapshot(item);
		const { showActionSheet } = useActionSheet();
		const serverVersion = useAppSelector(state => state.server.version);
		const isCustomCategoriesAvailable = useIsCustomCategoriesAvailable();
		const name = getRoomTitle(room);
		const testID = `rooms-list-view-item-${name}`;
		const avatar = getRoomAvatar(room);
		const isRead = getIsRead(room);
		const isInvited = isInviteSubscription(room);
		const date = room.roomUpdatedAt && formatDate(room.roomUpdatedAt);
		const alert = room.alert || room.tunread?.length;
		const userId = room.t === 'd' && id && !isGroupChat(room) ? id : null;
		const accessibilityDate = formatDateAccessibility(room.roomUpdatedAt);

		const handleOnPress = () => onPress(item);

		const showMoveToCategory = () =>
			showActionSheet({
				children: <MoveToCategorySheet room={room} />,
				fullContainer: true
			});
		const canMoveToCategory = isCustomCategoriesAvailable && room.t !== 'l';
		const onMoveToCategoryPress = canMoveToCategory ? showMoveToCategory : undefined;

		const showRoomActions = () => {
			runOnUISync(closeOpenSwipeItem);
			if (onShowActions) {
				onShowActions(item);
				return;
			}
			let isMoveToCategoryPicked = false;
			const pickMoveToCategory = () => {
				isMoveToCategoryPicked = true;
			};
			showActionSheet({
				options: getRoomActionsOptions({
					rid: room.rid,
					type: room.t,
					isRead,
					favorite: !!room.f,
					serverVersion,
					onMoveToCategoryPress: canMoveToCategory ? pickMoveToCategory : undefined
				}),
				onClose: () => {
					if (isMoveToCategoryPicked) {
						showMoveToCategory();
					}
				}
			});
		};

		const handleOnLongPress = async () => {
			if (onShowActions || isExternalKeyboardConnected() || (await AccessibilityInfo.isScreenReaderEnabled())) {
				showRoomActions();
			}
		};

		const onShowRoomActions = onShowActions || swipeEnabled ? showRoomActions : undefined;

		return (
			<RoomItem
				name={name}
				avatar={avatar}
				isGroupChat={isGroupChat(room)}
				isInvited={isInvited}
				isRead={isRead}
				onPress={handleOnPress}
				onLongPress={onShowRoomActions && handleOnLongPress}
				onShowActions={onShowRoomActions}
				onMoveToCategoryPress={onMoveToCategoryPress}
				date={date}
				accessibilityDate={accessibilityDate}
				width={width}
				favorite={room.f}
				rid={room.rid}
				userId={userId}
				testID={testID}
				type={room.t}
				isFocused={isFocused}
				prid={room.prid}
				hideUnreadStatus={room.hideUnreadStatus}
				hideMentionStatus={room.hideMentionStatus}
				alert={alert}
				lastMessage={room.lastMessage}
				showLastMessage={showLastMessage}
				username={username}
				useRealName={useRealName}
				unread={room.unread}
				userMentions={room.userMentions}
				groupMentions={room.groupMentions}
				tunread={room.tunread}
				tunreadUser={room.tunreadUser}
				tunreadGroup={room.tunreadGroup}
				swipeEnabled={swipeEnabled}
				navigationSwipeEdgeWidth={navigationSwipeEdgeWidth}
				teamMain={room.teamMain}
				autoJoin={autoJoin}
				showAvatar={showAvatar}
				displayMode={displayMode}
				status={room.t === 'l' ? room?.visitor?.status : null}
				sourceType={room.t === 'l' ? room.source : null}
				abacAttributes={room.abacAttributes}
			/>
		);
	}
);

export default RoomItemContainer;
