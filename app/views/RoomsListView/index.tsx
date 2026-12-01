import { useNavigation } from '@react-navigation/native';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { memo, useContext, useEffect } from 'react';
import { BackHandler, Platform, RefreshControl } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { shallowEqual, useStore } from 'react-redux';

import ActivityIndicator from '~/containers/ActivityIndicator';
import BackgroundContainer from '~/containers/BackgroundContainer';
import { ChangePasswordRequired } from '~/containers/ChangePasswordRequired';
import { FLOATING_ACTION_BUTTON_CLEARANCE } from '~/containers/FloatingActionButton';
import RoomItem from '~/containers/RoomItem';
import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { type IApplicationState } from '~/definitions/redux';
import { SupportedVersionsExpired } from '~/containers/SupportedVersions/SupportedVersionsExpired';
import i18n from '~/i18n';
import { MAX_SIDEBAR_WIDTH } from '~/lib/constants/tablet';
import { DRAWER_SWIPE_EDGE_WIDTH } from '~/lib/constants/gestures';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { getRoomAvatar } from '~/lib/methods/helpers/getRoomAvatar';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { getUidDirectMessage } from '~/lib/methods/helpers/getUidDirectMessage';
import { isRead } from '~/lib/methods/helpers/isRead';
import { hasNativeHeaderBar, isIOS } from '~/lib/methods/helpers/deviceInfo';
import { goRoom } from '~/lib/methods/helpers/goRoom';
import { events, logEvent } from '~/lib/methods/helpers/log';
import { getUserSelector } from '~/selectors/login';
import { type ChatsStackParamList } from '~/stacks/types';
import { useTheme } from '~/theme';
import Container from './components/Container';
import DeferredMount from './components/DeferredMount';
import FadeInOnMount from './components/FadeInOnMount';
import ListHeader from './components/ListHeader';
import NewMessageButton from './components/NewMessageButton';
import SectionHeader from './components/SectionHeader';
import SectionRevealFooter from './components/SectionRevealFooter';
import RoomsSearchProvider, { RoomsSearchContext } from './contexts/RoomsSearchProvider';
import { useCollapsedGroups } from './hooks/useCollapsedGroups';
import { type IMountFade } from './hooks/useFadeInOnMount';
import { useListLayout } from './hooks/useListLayout';
import { useHeader } from './hooks/useHeader';
import { useListFillAfterToggle } from './hooks/useListFillAfterToggle';
import { useNewMessage } from './hooks/useNewMessage';
import { useRefresh } from './hooks/useRefresh';
import { SECTION_REFLOW, useSectionToggleAnimation } from './hooks/useSectionToggleAnimation';
import { useSubscriptions } from './hooks/useSubscriptions';
import { useToggleViewport } from './hooks/useToggleViewport';
import { useWarmUpMessageBlocks } from './hooks/useWarmUpMessageBlocks';
import styles from './styles';

const RoomsListView = memo(function RoomsListView() {
	useHeader();
	useWarmUpMessageBlocks();
	const { searching, searchEnabled, searchResults, stopSearch } = useContext(RoomsSearchContext);
	const { colors } = useTheme();
	const username = useAppSelector(state => getUserSelector(state).username);
	const requirePasswordChange = useAppSelector(state => getUserSelector(state).requirePasswordChange);
	const useRealName = useAppSelector(state => state.settings.UI_Use_Real_Name) as boolean;
	const showLastMessage = useAppSelector(state => state.settings.Store_Last_Message) as boolean;
	const { displayMode, showAvatar } = useAppSelector(state => state.sortPreferences, shallowEqual);
	const isMasterDetail = useMasterDetail();
	const navigation = useNavigation<NativeStackNavigationProp<ChatsStackParamList>>();
	const { width } = useSafeAreaFrame();
	const { bottom } = useSafeAreaInsets();
	const { collapsedGroups, toggleGroup } = useCollapsedGroups();
	const { subscriptions, loading } = useSubscriptions(collapsedGroups);
	const listItems = searchEnabled ? searchResults : subscriptions;
	const { getItemLayout, onLayout, initialNumToRender } = useListLayout(listItems);
	const { settle, listFill } = useListFillAfterToggle();
	const { viewportAt } = useToggleViewport(listItems, getItemLayout);
	const { onToggle, rowFadeIn, rowExiting, badgeFadeIn, badgeExiting, revealKey, coverEntering, coverExiting } =
		useSectionToggleAnimation(collapsedGroups, toggleGroup, subscriptions.length);
	const store = useStore<IApplicationState>();
	const focusedRoom = useAppSelector(state => (isMasterDetail ? state.room.subscribedRoom : undefined));
	const changingServer = useAppSelector(state => state.server.changingServer);
	const { refreshing, onRefresh } = useRefresh({ searching });
	const supportedVersionsStatus = useAppSelector(state => state.supportedVersions.status);
	const { canCreateRoom, goToNewMessage } = useNewMessage();
	const showNewMessageButton = !hasNativeHeaderBar && canCreateRoom && !searchEnabled;

	useEffect(() => {
		const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
			if (searchEnabled) {
				stopSearch();
				navigation.goBack();
				return true;
			}
			return false;
		});
		return () => subscription.remove();
	}, [searchEnabled]);

	const onPressItem = (item = {} as IRoomItem) => {
		if (!isMasterDetail && !navigation.isFocused()) {
			return;
		}
		if (item.rid === store.getState().room.subscribedRoom) {
			return;
		}

		logEvent(events.RL_GO_ROOM);
		stopSearch();
		goRoom({ item, isMasterDetail });
	};

	const onOpenSection = (header: string, title: string) => {
		stopSearch();
		navigation.navigate('CategoryView', { header, title });
	};

	const onSectionToggle = (header: string, headerBottom: number) => {
		settle.start(viewportAt(header, headerBottom));
		onToggle(header, headerBottom);
	};

	const renderItem = ({ item, index }: { item: IRoomItem; index: number }) => {
		const { offset, length } = getItemLayout(listItems, index);
		const fadeIn: IMountFade = {
			spring: rowFadeIn.spring,
			fadesOnMount: () => settle.wasOnScreen(offset, length) && rowFadeIn.fadesOnMount()
		};

		if (item.separator) {
			return (
				<FadeInOnMount fadeIn={fadeIn} exiting={rowExiting}>
					<SectionHeader
						header={item.rid}
						title={item.name}
						collapsed={collapsedGroups.has(item.rid)}
						empty={item.empty}
						unread={item.unread}
						userMentions={item.userMentions}
						groupMentions={item.groupMentions}
						tunread={item.tunread}
						tunreadUser={item.tunreadUser}
						tunreadGroup={item.tunreadGroup}
						onToggle={onSectionToggle}
						onOpen={onOpenSection}
						badgeFadeIn={badgeFadeIn}
						badgeExiting={badgeExiting}
					/>
				</FadeInOnMount>
			);
		}

		const id = item.search && item.t === 'd' ? item._id : getUidDirectMessage(item);
		const swipeEnabled = !(item?.search || item?.joinCodeRequired || item?.outside);

		return (
			<FadeInOnMount fadeIn={fadeIn} exiting={rowExiting}>
				<DeferredMount settle={settle} offset={offset} height={length}>
					<RoomItem
						item={item}
						id={id}
						username={username}
						showLastMessage={showLastMessage}
						onPress={onPressItem}
						width={isMasterDetail ? MAX_SIDEBAR_WIDTH : width}
						useRealName={useRealName}
						getRoomTitle={getRoomTitle}
						getRoomAvatar={getRoomAvatar}
						getIsRead={isRead}
						isFocused={focusedRoom === item.rid}
						swipeEnabled={swipeEnabled}
						navigationSwipeEdgeWidth={isMasterDetail ? 0 : DRAWER_SWIPE_EDGE_WIDTH}
						showAvatar={showAvatar}
						displayMode={displayMode}
					/>
				</DeferredMount>
			</FadeInOnMount>
		);
	};

	if (loading || changingServer) {
		return <ActivityIndicator />;
	}

	if (supportedVersionsStatus === 'expired') {
		return <SupportedVersionsExpired />;
	}

	if (requirePasswordChange) {
		return <ChangePasswordRequired navigation={navigation} />;
	}

	if (searchEnabled && searchResults.length === 0) {
		if (searching) {
			return <ActivityIndicator />;
		}
		return <BackgroundContainer text={i18n.t('No_rooms_found')} />;
	}

	return (
		<>
			<Animated.FlatList
				data={listItems}
				keyExtractor={item => `${item.rid}-${searchEnabled}`}
				style={[styles.list, { backgroundColor: hasNativeHeaderBar ? colors.surfaceNeutral : colors.surfaceTint }]}
				contentContainerStyle={[
					hasNativeHeaderBar && [styles.listContent, { backgroundColor: colors.surfaceTint }],
					{
						paddingBottom:
							Platform.select({ ios: 0, default: bottom }) + (showNewMessageButton ? FLOATING_ACTION_BUTTON_CLEARANCE : 0)
					}
				]}
				renderItem={renderItem}
				strictMode
				itemLayoutAnimation={SECTION_REFLOW}
				ListHeaderComponent={ListHeader}
				ListFooterComponent={
					searching ? (
						<ActivityIndicator />
					) : (
						<SectionRevealFooter revealKey={revealKey} entering={coverEntering} exiting={coverExiting} />
					)
				}
				removeClippedSubviews={false}
				getItemLayout={getItemLayout}
				contentInsetAdjustmentBehavior={isIOS ? 'automatic' : undefined}
				keyboardShouldPersistTaps='always'
				initialNumToRender={initialNumToRender}
				onLayout={onLayout}
				refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.fontSecondaryInfo} />}
				windowSize={9}
				maxToRenderPerBatch={listFill.maxToRenderPerBatch}
				updateCellsBatchingPeriod={listFill.updateCellsBatchingPeriod}
				onEndReachedThreshold={0.5}
				keyboardDismissMode={isIOS ? 'on-drag' : 'none'}
			/>
			{showNewMessageButton ? <NewMessageButton onPress={goToNewMessage} /> : null}
		</>
	);
});

const RoomsListViewWithProvider = () => (
	<RoomsSearchProvider>
		<Container>
			<RoomsListView />
		</Container>
	</RoomsSearchProvider>
);

export default memo(RoomsListViewWithProvider);
