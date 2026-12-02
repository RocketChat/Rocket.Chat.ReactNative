import { useEffect, useRef, memo } from 'react';
import { type CompositeNavigationProp, useNavigation } from '@react-navigation/native';
import { type NativeStackNavigationOptions, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FlatList, type ListRenderItem } from 'react-native';
import { shallowEqual, useSelector } from 'react-redux';

import I18n from '~/i18n';
import RoomItem from '~/containers/RoomItem';
import { getUserSelector } from '~/selectors/login';
import { useTheme } from '~/theme';
import SafeAreaView from '~/containers/SafeAreaView';
import { goRoom } from '~/lib/methods/helpers/goRoom';
import { headerLeftCloseModal } from '~/lib/methods/helpers/navigation/headerActions';
import { events, logEvent } from '~/lib/methods/helpers/log';
import { getInquiryQueueSelector } from '../selectors/inquiry';
import { type IOmnichannelRoom } from '~/definitions/IRoom';
import { type IApplicationState } from '~/definitions/redux';
import { MAX_SIDEBAR_WIDTH } from '~/lib/constants/tablet';
import { type ChatsStackParamList } from '~/stacks/types';
import { type MasterDetailInsideStackParamList } from '~/stacks/MasterDetailStack/types';
import { getRoomAvatar } from '~/lib/methods/helpers/getRoomAvatar';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { getUidDirectMessage } from '~/lib/methods/helpers/getUidDirectMessage';
import { isIOS, isTablet } from '~/lib/methods/helpers/deviceInfo';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { DisplayMode } from '~/lib/constants/constantDisplayMode';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';

type TNavigation = CompositeNavigationProp<
	NativeStackNavigationProp<ChatsStackParamList, 'QueueListView'>,
	NativeStackNavigationProp<MasterDetailInsideStackParamList>
>;

const INITIAL_NUM_TO_RENDER = isTablet ? 20 : 12;

const keyExtractor = (item: IOmnichannelRoom) => item.rid;

const QueueListView = memo(() => {
	const navigation = useNavigation<TNavigation>();
	const getScrollRef = useRef<FlatList<IOmnichannelRoom>>(null);
	const { colors } = useTheme();
	const { width, rowHeight, rowHeightCondensed } = useResponsiveLayout();

	const { username } = useSelector(
		(state: IApplicationState) => ({
			userId: getUserSelector(state).id,
			username: getUserSelector(state).username,
			token: getUserSelector(state).token
		}),
		shallowEqual
	);

	const { showAvatar, displayMode } = useSelector(
		(state: IApplicationState) => ({
			showAvatar: state.sortPreferences.showAvatar,
			displayMode: state.sortPreferences.displayMode
		}),
		shallowEqual
	);

	const isMasterDetail = useMasterDetail();
	const useRealName = useSelector((state: IApplicationState) => state.settings.UI_Use_Real_Name);
	const queued = useSelector((state: IApplicationState) => getInquiryQueueSelector(state));

	useEffect(() => {
		const options: NativeStackNavigationOptions = {
			title: I18n.t('Queued_chats')
		};
		if (isMasterDetail) {
			Object.assign(options, headerLeftCloseModal(navigation, 'directory-view-close'));
		}
		navigation.setOptions(options);
	}, [isMasterDetail, navigation]);

	const getItemLayout = (_data: ArrayLike<IOmnichannelRoom> | null | undefined, index: number) => {
		const height = displayMode === DisplayMode.Condensed ? rowHeightCondensed : rowHeight;
		return {
			length: height,
			offset: height * index,
			index
		};
	};

	const onPressItem = (item = {} as IOmnichannelRoom) => {
		logEvent(events.QL_GO_ROOM);
		goRoom({
			item: {
				...item,
				// we're calling v as visitor on our mergeSubscriptionsRooms
				visitor: item.v
			},
			isMasterDetail
		});
	};

	const renderItem: ListRenderItem<IOmnichannelRoom> = ({ item }) => {
		const id = getUidDirectMessage(item);
		return (
			<RoomItem
				item={item}
				id={id}
				username={username}
				onPress={onPressItem}
				width={isMasterDetail ? MAX_SIDEBAR_WIDTH : width}
				useRealName={!!useRealName}
				getRoomTitle={getRoomTitle}
				getRoomAvatar={getRoomAvatar}
				swipeEnabled={false}
				showAvatar={showAvatar}
				displayMode={displayMode}
			/>
		);
	};

	return (
		<SafeAreaView testID='queue-list-view' style={{ backgroundColor: colors.surfaceTint }}>
			<FlatList
				contentInsetAdjustmentBehavior={nativeHeaderContentInset}
				ref={getScrollRef}
				data={queued}
				extraData={queued}
				keyExtractor={keyExtractor}
				style={{ backgroundColor: colors.surfaceTint }}
				renderItem={renderItem}
				getItemLayout={getItemLayout}
				removeClippedSubviews={isIOS}
				keyboardShouldPersistTaps='always'
				initialNumToRender={INITIAL_NUM_TO_RENDER}
				windowSize={9}
				onEndReachedThreshold={0.5}
			/>
		</SafeAreaView>
	);
});

export default QueueListView;
