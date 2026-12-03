import { memo } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useActionSheet } from '../ActionSheet/Provider';
import { type IRoomItemContainerProps } from './interfaces';
import RoomItemContent from './RoomItemContent';
import Touchable from './Touchable';
import { getRoomActionsOptions } from './getRoomActionsOptions';
import { isExternalKeyboardConnected } from '~/lib/methods/helpers/externalInput';
import { takeRoomSnapshot } from './hooks/useRoomSnapshot';
import { useRoomSwipeState } from './hooks/useRoomSwipeState';
import MoveToCategorySheet from '../MoveToCategorySheet';
import { useIsCustomCategoriesAvailable } from '~/views/RoomsListView/hooks/useSidebarCategories';
import { store as reduxStore } from '~/lib/store/auxStore';

const getDefaultRoomTitle = () => 'title';
const getDefaultRoomAvatar = () => '';
const getDefaultIsRead = () => false;

const RoomItemContainer = memo(
	({
		item,
		id,
		onPress,
		onLongPress,
		width,
		isFocused,
		showLastMessage,
		username,
		useRealName,
		autoJoin,
		showAvatar,
		displayMode,
		getRoomTitle = getDefaultRoomTitle,
		getRoomAvatar = getDefaultRoomAvatar,
		getIsRead = getDefaultIsRead,
		swipeEnabled = true,
		navigationSwipeEdgeWidth
	}: IRoomItemContainerProps) => {
		const { rid, type, favorite, isRead } = useRoomSwipeState(item, getIsRead);
		const { showActionSheet } = useActionSheet();
		const isCustomCategoriesAvailable = useIsCustomCategoriesAvailable();
		const canMoveToCategory = isCustomCategoriesAvailable && type !== 'l';

		const handleOnPress = () => onPress(item);

		const showMoveToCategory = () =>
			showActionSheet({
				children: <MoveToCategorySheet room={takeRoomSnapshot(item)} />,
				fullContainer: true
			});

		const handleOnLongPress = async () => {
			if (onLongPress) {
				onLongPress(item);
				return;
			}
			const isScreenReaderEnabled = await AccessibilityInfo.isScreenReaderEnabled();
			const hasExternalKeyboard = isExternalKeyboardConnected();

			if (item.separator || !swipeEnabled || (!isScreenReaderEnabled && !hasExternalKeyboard)) {
				return;
			}
			let isMoveToCategoryPicked = false;
			const pickMoveToCategory = () => {
				isMoveToCategoryPicked = true;
			};
			showActionSheet({
				options: getRoomActionsOptions({
					rid,
					type,
					isRead,
					favorite,
					serverVersion: reduxStore.getState().server.version,
					onMoveToCategoryPress: canMoveToCategory ? pickMoveToCategory : undefined
				}),
				onClose: () => {
					if (isMoveToCategoryPicked) {
						showMoveToCategory();
					}
				}
			});
		};

		return (
			<Touchable
				onPress={handleOnPress}
				onLongPress={handleOnLongPress}
				onMoveToCategoryPress={canMoveToCategory ? showMoveToCategory : undefined}
				width={width}
				favorite={favorite}
				isRead={isRead}
				rid={rid}
				type={type}
				isFocused={!!isFocused}
				swipeEnabled={swipeEnabled}
				navigationSwipeEdgeWidth={navigationSwipeEdgeWidth}
				displayMode={displayMode}>
				<RoomItemContent
					item={item}
					id={id}
					showLastMessage={showLastMessage}
					username={username}
					useRealName={useRealName}
					autoJoin={autoJoin}
					showAvatar={showAvatar}
					displayMode={displayMode}
					getRoomTitle={getRoomTitle}
					getRoomAvatar={getRoomAvatar}
				/>
			</Touchable>
		);
	}
);

export default RoomItemContainer;
