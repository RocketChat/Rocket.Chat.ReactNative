import { Q } from '@nozbe/watermelondb';
import { type NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { AccessibilityInfo, Alert, FlatList, Keyboard, PixelRatio } from 'react-native';
import { connect } from 'react-redux';
import { type EdgeInsets, withSafeAreaInsets } from 'react-native-safe-area-context';
import { type SearchBarCommands } from 'react-native-screens';
import { Component, createRef } from 'react';

import { deleteRoom } from '../actions/room';
import { DisplayMode } from '../lib/constants/constantDisplayMode';
import { textInputDebounceTime } from '../lib/constants/debounceConfig';
import { themes } from '../lib/constants/colors';
import { type TActionSheetOptions, type TActionSheetOptionsItem, withActionSheet } from '../containers/ActionSheet/Provider';
import ActivityIndicator from '../containers/ActivityIndicator';
import BackgroundContainer from '../containers/BackgroundContainer';
import RoomHeader from '../containers/RoomHeader';
import SafeAreaView from '../containers/SafeAreaView';
import { type IApplicationState } from '../definitions/redux';
import { type IBaseScreen } from '../definitions';
import { type TSubscriptionModel } from '../definitions/ISubscription';
import { ERoomType } from '../definitions/ERoomType';
import { withDimensions } from '../lib/hooks/withDimensions';
import { withMasterDetail } from '../lib/hooks/useMasterDetail';
import { BASE_ROW_HEIGHT, BASE_ROW_HEIGHT_CONDENSED } from '../lib/hooks/useResponsiveLayout/useResponsiveLayout';
import I18n from '../i18n';
import { type IHeaderAction } from '~/lib/methods/helpers/navigation/headerActions';
import { searchHeaderOptions } from '~/lib/methods/helpers/navigation/searchHeaderOptions';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import database from '../lib/database';
import { getSubscriptionByRoomId } from '../lib/database/services/Subscription';
import { CustomIcon } from '../containers/CustomIcon';
import RoomItem from '../containers/RoomItem';
import { type ChatsStackParamList } from '../stacks/types';
import { withTheme } from '../theme';
import { goRoom } from '../lib/methods/helpers/goRoom';
import { showErrorAlert, showErrorAlertWithEMessage } from '../lib/methods/helpers/info';
import log, { events, logEvent } from '../lib/methods/helpers/log';
import { getRoomAvatar } from '../lib/methods/helpers/getRoomAvatar';
import { getRoomTitle } from '../lib/methods/helpers/getRoomTitle';
import { hasPermission } from '../lib/methods/helpers/hasPermission';
import { debounce } from '../lib/methods/helpers/debounce';
import { hasNativeHeaderBar, isIOS } from '../lib/methods/helpers/deviceInfo';
import { compareServerVersion } from '../lib/methods/helpers/compareServerVersion';
import { getRoomInfo, getTeamListRoom, updateTeamRoom, removeTeamRoom } from '../lib/services/restApi';

const API_FETCH_COUNT = 25;

const keyExtractor = (item: IItem) => item._id;

export interface IItem {
	_id: ERoomType;
	fname: string;
	customFields: object;
	broadcast: boolean;
	encrypted: boolean;
	name: string;
	t: string;
	msgs: number;
	usersCount: number;
	u: { _id: string; name: string };
	ts: string;
	ro: boolean;
	teamId: string;
	default: boolean;
	sysMes: boolean;
	_updatedAt: string;
	teamDefault: boolean;
}

interface ITeamChannelsViewState {
	loading: boolean;
	loadingMore: boolean;
	data: IItem[];
	isSearching: boolean;
	searchText: string | null;
	search: IItem[];
	end: boolean;
	showCreate: boolean;
}

interface ITeamChannelsViewProps extends IBaseScreen<ChatsStackParamList, 'TeamChannelsView'> {
	serverVersion: string;
	useRealName: boolean;
	width: number;
	StoreLastMessage: boolean;
	addTeamChannelPermission: string[];
	moveRoomToTeamPermission: string[];
	editTeamChannelPermission: string[];
	removeTeamChannelPermission: string[];
	createCPermission: string[];
	createTeamChannelPermission: string[];
	createPPermission: string[];
	createTeamGroupPermission: string[];
	deleteCPermission: string[];
	deletePPermission: string[];
	deleteTeamChannelPermission: string[];
	deleteTeamGroupPermission: string[];
	showActionSheet: (options: TActionSheetOptions) => void;
	showAvatar: boolean;
	displayMode: DisplayMode;
	insets: EdgeInsets;
}
class TeamChannelsView extends Component<ITeamChannelsViewProps, ITeamChannelsViewState> {
	private teamId: string;
	private joined: boolean;
	private teamChannels: TSubscriptionModel[];
	private team: TSubscriptionModel;

	private searchBarRef = createRef<SearchBarCommands>();

	constructor(props: ITeamChannelsViewProps) {
		super(props);
		this.teamChannels = [];
		this.team = {} as TSubscriptionModel;
		this.joined = props.route.params?.joined;
		this.teamId = props.route.params?.teamId;
		this.state = {
			loading: true,
			loadingMore: false,
			data: [],
			isSearching: false,
			searchText: '',
			search: [],
			end: false,
			showCreate: false
		};
		this.loadTeam();
		this.setHeader();
	}

	componentDidMount() {
		this.load();
	}

	hasCreatePermission = async () => {
		const {
			addTeamChannelPermission,
			moveRoomToTeamPermission,
			serverVersion,
			createCPermission,
			createPPermission,
			createTeamChannelPermission,
			createTeamGroupPermission
		} = this.props;
		if (compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '7.0.0')) {
			const createPermissions =
				this.team.t === 'c' ? [createCPermission, createTeamChannelPermission] : [createPPermission, createTeamGroupPermission];
			const result = await hasPermission([moveRoomToTeamPermission, ...createPermissions], this.team.rid);
			return result.some(Boolean);
		}
		const createPermissions = this.team.t === 'c' ? [createCPermission] : [createPPermission];
		const result = await hasPermission([addTeamChannelPermission, ...createPermissions], this.team.rid);
		return result.some(Boolean);
	};

	loadTeam = async () => {
		const { loading, data } = this.state;

		const db = database.active;
		try {
			const subCollection = db.get('subscriptions');
			this.teamChannels = await subCollection.query(Q.where('team_id', Q.eq(this.teamId))).fetch();
			this.team = this.teamChannels?.find((channel: TSubscriptionModel) => channel.teamMain) as TSubscriptionModel;
			this.setHeader();

			if (!this.team) {
				throw new Error();
			}

			const hasCreatePermission = await this.hasCreatePermission();
			if (hasCreatePermission) {
				this.setState({ showCreate: true }, () => this.setHeader());
			}

			if (loading && data.length) {
				this.setState({ loading: false });
			}
		} catch {
			const { navigation } = this.props;
			navigation.pop();
			showErrorAlert(I18n.t('Team_not_found'));
		}
	};

	get isFiltering() {
		const { isSearching, searchText } = this.state;
		return isSearching && !!searchText;
	}

	load = debounce(async () => {
		const { loadingMore, data, search, searchText, end } = this.state;
		const { isFiltering } = this;

		const length = isFiltering ? search.length : data.length;
		if (loadingMore || end) {
			return;
		}

		this.setState({ loadingMore: true });
		try {
			const result = await getTeamListRoom({
				teamId: this.teamId,
				offset: length,
				count: API_FETCH_COUNT,
				type: 'all',
				filter: searchText
			});

			if (result.success) {
				const newState = {
					loading: false,
					loadingMore: false,
					end: result.rooms.length < API_FETCH_COUNT
				} as ITeamChannelsViewState;

				if (isFiltering) {
					newState.search = [...search, ...result.rooms] as IItem[];
				} else {
					newState.data = [...data, ...result.rooms] as IItem[];
				}

				this.setState(newState);
			} else {
				this.setState({ loading: false, loadingMore: false });
			}
		} catch (e) {
			log(e);
			this.setState({ loading: false, loadingMore: false });
		}
	}, 300);

	setHeader = () => {
		const { isSearching, showCreate } = this.state;
		const { navigation } = this.props;

		const { team } = this;
		if (!team) {
			return;
		}

		const createAction: IHeaderAction = {
			label: I18n.t('Add_Channel_to_Team'),
			icon: 'create',
			testID: 'team-channels-view-create',
			onPress: () => navigation.navigate('AddChannelTeamView', { teamId: this.teamId, rid: this.team.rid, t: this.team.t as any })
		};
		const titleOptions: NativeStackNavigationOptions = hasNativeHeaderBar
			? {
					headerTitle: getRoomTitle(team),
					headerSubtitle: team.topic,
					onHeaderTitlePress: () => this.goRoomActionsView()
				}
			: {
					headerTitle: () => (
						<RoomHeader
							title={getRoomTitle(team)}
							subtitle={team.topic}
							type={team.t}
							onPress={this.goRoomActionsView}
							teamMain
						/>
					)
				};

		navigation.setOptions(
			searchHeaderOptions({
				isSearching,
				searchBarRef: this.searchBarRef,
				onSearchPress: this.onSearchPress,
				onChangeText: this.onSearchChangeText,
				onCancel: this.onCancelSearchPress,
				testIDPrefix: 'team-channels-view',
				options: { headerLeft: undefined, ...titleOptions },
				rightActions: showCreate ? [createAction] : []
			})
		);
	};

	onSearchPress = () => {
		logEvent(events.TC_SEARCH);
		this.setState({ isSearching: true }, () => {
			if (!hasNativeHeaderBar) {
				this.setHeader();
			}
		});
	};

	onSearchChangeText = debounce((searchText: string) => {
		this.setState(
			{
				searchText,
				search: [],
				loading: !!searchText,
				loadingMore: false,
				end: false
			},
			() => {
				if (searchText) {
					this.load();
				}
			}
		);
	}, textInputDebounceTime);

	onCancelSearchPress = () => {
		logEvent(events.TC_CANCEL_SEARCH);
		const { isSearching } = this.state;
		if (!isSearching) {
			return;
		}
		Keyboard.dismiss();
		this.setState(
			{
				searchText: null,
				isSearching: false,
				search: [],
				loadingMore: false,
				end: false
			},
			() => {
				if (!hasNativeHeaderBar) {
					this.setHeader();
				}
			}
		);
	};

	goRoomActionsView = (screen?: string) => {
		logEvent(events.TC_GO_ACTIONS);
		const { team, joined } = this;
		const { navigation, isMasterDetail } = this.props;
		if (!team) {
			return;
		}
		if (isMasterDetail && screen) {
			navigation.navigate('ModalStackNavigator', {
				screen: 'RoomActionsView',
				params: {
					rid: team.rid,
					t: team.t,
					room: team,
					joined
				}
			});
		} else {
			navigation.navigate('RoomActionsView', {
				rid: team.rid,
				t: team.t,
				room: team,
				joined
			});
		}
	};

	onPressItem = debounce(
		async (item: IItem) => {
			logEvent(events.TC_GO_ROOM);
			const { isMasterDetail } = this.props;
			try {
				const subscription = await getSubscriptionByRoomId(item._id);
				if (subscription) {
					goRoom({ item: subscription, isMasterDetail });
					return;
				}
				let params = {};
				const result = await getRoomInfo(item._id);
				if (result.success) {
					params = {
						rid: item._id,
						name: getRoomTitle(result.room),
						joinCodeRequired: result.room.joinCodeRequired,
						t: result.room.t,
						teamId: result.room.teamId
					};
				}
				goRoom({ item: params, isMasterDetail });
			} catch (e: any) {
				if (e?.data?.error === 'not-allowed') {
					showErrorAlert(I18n.t('error-not-allowed'));
				} else {
					showErrorAlertWithEMessage(e);
				}
			}
		},
		1000,
		true
	);

	toggleAutoJoin = async (item: IItem) => {
		logEvent(events.TC_TOGGLE_AUTOJOIN);
		try {
			const { data } = this.state;
			const result = await updateTeamRoom({ roomId: item._id, isDefault: !item.teamDefault });
			if (result.success) {
				const newData = data.map(i => {
					if (i._id === item._id) {
						i.teamDefault = !i.teamDefault;
					}
					return i;
				});
				this.setState({ data: newData });
			}
		} catch (e) {
			logEvent(events.TC_TOGGLE_AUTOJOIN_F);
			log(e);
		}
	};

	remove = (item: IItem) => {
		Alert.alert(
			I18n.t('Confirmation'),
			I18n.t('Remove_Team_Room_Warning'),
			[
				{
					text: I18n.t('Cancel'),
					style: 'cancel'
				},
				{
					text: I18n.t('Yes_action_it', { action: I18n.t('remove') }),
					style: 'destructive',
					onPress: () => this.removeRoom(item)
				}
			],
			{ cancelable: false }
		);
	};

	removeRoom = async (item: IItem) => {
		logEvent(events.TC_DELETE_ROOM);
		try {
			const { data } = this.state;
			const result = await removeTeamRoom({ roomId: item._id, teamId: this.team.teamId as string });
			if (result.success) {
				const newData = data.filter(room => result.room._id !== room._id);
				this.setState({ data: newData });
			}
		} catch (e) {
			logEvent(events.TC_DELETE_ROOM_F);
			log(e);
		}
	};

	delete = (item: IItem) => {
		logEvent(events.TC_DELETE_ROOM);
		const { dispatch } = this.props;

		Alert.alert(
			I18n.t('Are_you_sure_question_mark'),
			I18n.t('Delete_Room_Warning'),
			[
				{
					text: I18n.t('Cancel'),
					style: 'cancel'
				},
				{
					text: I18n.t('Yes_action_it', { action: I18n.t('delete') }),
					style: 'destructive',
					onPress: () => dispatch(deleteRoom(ERoomType.c, item))
				}
			],
			{ cancelable: false }
		);
	};

	hasDeletePermission = async (rid: string, t: 'c' | 'p') => {
		const { serverVersion, deleteCPermission, deletePPermission, deleteTeamChannelPermission, deleteTeamGroupPermission } =
			this.props;
		if (compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '7.0.0')) {
			const permissions =
				t === 'c' ? [deleteTeamChannelPermission, deleteTeamGroupPermission] : [deletePPermission, deletePPermission];
			const result = await hasPermission(permissions, rid);
			return result[0] && result[1];
		}

		const result = await hasPermission([t === 'c' ? deleteCPermission : deletePPermission], rid);
		return result[0];
	};

	showChannelActions = async (item: IItem) => {
		logEvent(events.ROOM_SHOW_BOX_ACTIONS);
		const {
			showActionSheet,
			editTeamChannelPermission,
			deleteCPermission,
			deletePPermission,
			theme,
			removeTeamChannelPermission
		} = this.props;
		const isAutoJoinChecked = item.teamDefault;
		const autoJoinIcon = isAutoJoinChecked ? 'checkbox-checked' : 'checkbox-unchecked';
		const autoJoinIconColor = isAutoJoinChecked ? themes[theme].fontHint : themes[theme].fontDefault;

		const options: TActionSheetOptionsItem[] = [];

		const permissionsTeam = await hasPermission([editTeamChannelPermission], this.team.rid);
		if (permissionsTeam[0]) {
			options.push({
				title: I18n.t('Auto-join'),
				icon: item.t === 'p' ? 'channel-private' : 'channel-public',
				onPress: () => this.toggleAutoJoin(item),
				right: () => (
					<CustomIcon
						testID={isAutoJoinChecked ? 'auto-join-checked' : 'auto-join-unchecked'}
						name={autoJoinIcon}
						size={20}
						color={autoJoinIconColor}
					/>
				),
				testID: 'action-sheet-auto-join'
			});
		}

		const permissionsRemoveTeam = await hasPermission([removeTeamChannelPermission], this.team.rid);
		if (permissionsRemoveTeam[0]) {
			options.push({
				title: I18n.t('Remove_from_Team'),
				icon: 'close',
				danger: true,
				onPress: () => this.remove(item),
				testID: 'action-sheet-remove-from-team'
			});
		}

		const permissionsChannel = await hasPermission([item.t === 'c' ? deleteCPermission : deletePPermission], item._id);
		if (permissionsChannel[0]) {
			options.push({
				title: I18n.t('Delete'),
				icon: 'delete',
				danger: true,
				onPress: () => this.delete(item),
				testID: 'action-sheet-delete'
			});
		}

		if (options.length === 0) {
			AccessibilityInfo.announceForAccessibilityWithOptions(I18n.t('No_actions_available'), { queue: true });
			return;
		}
		showActionSheet({ options });
	};

	getItemLayout = (_data: ArrayLike<IItem> | null | undefined, index: number) => {
		const { displayMode } = this.props;
		const base = displayMode === DisplayMode.Condensed ? BASE_ROW_HEIGHT_CONDENSED : BASE_ROW_HEIGHT;
		const rowHeight = PixelRatio.roundToNearestPixel(base * PixelRatio.getFontScale());
		return {
			length: rowHeight,
			offset: rowHeight * index,
			index
		};
	};

	renderItem = ({ item }: { item: IItem }) => {
		const { StoreLastMessage, useRealName, width, showAvatar, displayMode } = this.props;
		return (
			<RoomItem
				item={item}
				showLastMessage={StoreLastMessage}
				onPress={this.onPressItem}
				width={width}
				onShowActions={this.showChannelActions}
				useRealName={useRealName}
				getRoomTitle={getRoomTitle}
				getRoomAvatar={getRoomAvatar}
				swipeEnabled={false}
				autoJoin={item.teamDefault}
				showAvatar={showAvatar}
				displayMode={displayMode}
			/>
		);
	};

	renderFooter = () => {
		const { loadingMore } = this.state;
		if (loadingMore) {
			return <ActivityIndicator />;
		}
		return null;
	};

	renderScroll = () => {
		const { loading, data, search } = this.state;
		const { insets, theme } = this.props;
		const { isFiltering } = this;
		if (loading) {
			return <BackgroundContainer loading />;
		}
		if (isFiltering && !search.length) {
			return <BackgroundContainer text={I18n.t('No_channels_in_team')} />;
		}
		if (!isFiltering && !data.length) {
			return <BackgroundContainer text={I18n.t('No_channels_in_team')} />;
		}

		return (
			<FlatList
				data={isFiltering ? search : data}
				extraData={isFiltering ? search : data}
				keyExtractor={keyExtractor}
				renderItem={this.renderItem}
				getItemLayout={this.getItemLayout}
				removeClippedSubviews={isIOS}
				style={{ backgroundColor: themes[theme].surfaceTint }}
				contentInsetAdjustmentBehavior={nativeHeaderContentInset}
				keyboardShouldPersistTaps='always'
				onEndReached={() => this.load()}
				onEndReachedThreshold={0.5}
				contentContainerStyle={{ paddingBottom: hasNativeHeaderBar ? 0 : insets.bottom }}
				ListFooterComponent={this.renderFooter}
			/>
		);
	};

	render() {
		console.count(`${this.constructor.name}.render calls`);
		return <SafeAreaView testID='team-channels-view'>{this.renderScroll()}</SafeAreaView>;
	}
}

const mapStateToProps = (state: IApplicationState) => ({
	serverVersion: state.server.version,
	useRealName: state.settings.UI_Use_Real_Name,
	StoreLastMessage: state.settings.Store_Last_Message,
	addTeamChannelPermission: state.permissions['add-team-channel'],
	moveRoomToTeamPermission: state.permissions['move-room-to-team'],
	editTeamChannelPermission: state.permissions['edit-team-channel'],
	removeTeamChannelPermission: state.permissions['remove-team-channel'],
	deleteCPermission: state.permissions['delete-c'],
	createCPermission: state.permissions['create-c'],
	createTeamChannelPermission: state.permissions['create-team-channel'],
	createPPermission: state.permissions['create-p'],
	createTeamGroupPermission: state.permissions['create-team-group'],
	deleteTeamChannelPermission: state.permissions['delete-team-channel'],
	deletePPermission: state.permissions['delete-p'],
	deleteTeamGroupPermission: state.permissions['delete-team-group'],
	showAvatar: state.sortPreferences.showAvatar,
	displayMode: state.sortPreferences.displayMode
});

export default connect(mapStateToProps)(
	withDimensions(withTheme(withActionSheet(withMasterDetail(withSafeAreaInsets(TeamChannelsView)))))
);
