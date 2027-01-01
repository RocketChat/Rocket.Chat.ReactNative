import { type NavigationProp, type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { type ReactElement, useCallback, useEffect, useEffectEvent, useLayoutEffect, useReducer, useRef } from 'react';
import { FlatList, Text } from 'react-native';
import { shallowEqual } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type TActionSheetOptionsItem, useActionSheet } from '~/containers/ActionSheet/Provider';
import { sendLoadingEvent } from '~/containers/Loading';
import ActivityIndicator from '~/containers/ActivityIndicator';
import { CustomIcon, type TIconsName } from '~/containers/CustomIcon';
import SafeAreaView from '~/containers/SafeAreaView';
import RowSeparator from '~/containers/NativeListRow/components/Separator';
import SearchBox from '~/containers/SearchBox';
import UserItem from '~/containers/UserItem';
import { type IGetRoomRoles } from '~/definitions/IRole';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { type TUserModel } from '~/definitions/IUser';
import I18n from '~/i18n';
import { stackedSearchBarOptions, nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { headerRightActions } from '~/lib/methods/helpers/navigation/headerActions';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { usePermissions } from '~/lib/hooks/usePermissions';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { isGroupChat } from '~/lib/methods/helpers/isGroupChat';
import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import { handleIgnore } from '~/lib/methods/helpers/handleIgnore';
import { showConfirmationAlert } from '~/lib/methods/helpers/info';
import log from '~/lib/methods/helpers/log';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import { getRoomMembers } from '~/lib/services/restApi';
import { type TSupportedPermissions } from '~/reducers/permissions';
import { getUserSelector } from '~/selectors/login';
import { type ModalStackParamList } from '~/stacks/MasterDetailStack/types';
import { useTheme } from '~/theme';
import ActionsSection from './components/ActionsSection';
import {
	fetchRole,
	fetchRoomMembersRoles,
	handleLeader,
	handleModerator,
	handleMute,
	handleOwner,
	handleRemoveFromTeam,
	handleRemoveUserFromRoom,
	navToDirectMessage,
	type TRoomType
} from './helpers';
import styles from './styles';

const PAGE_SIZE = 25;

interface IRoomMembersViewState {
	isLoading: boolean;
	allUsers: boolean;
	filtering: string;
	members: TUserModel[];
	room: TSubscriptionModel;
	end: boolean;
	roomRoles?: IGetRoomRoles[];
	filter: string;
	page: number;
}

const mergeMembersPage = (members: TUserModel[], membersResult: TUserModel[], page: number) => {
	const existingIds = new Set(members.map(m => m._id));
	const membersResultFiltered = membersResult?.filter((member: TUserModel) => !existingIds.has(member._id));

	// Safety check: if page is 0, we replace the list entirely
	return {
		members: page === 0 ? membersResultFiltered : [...members, ...(membersResultFiltered || [])],
		end: membersResult?.length < PAGE_SIZE
	};
};

const RightIcon = ({ check, label }: { check: boolean; label: string }) => {
	const { colors } = useTheme();
	return (
		<CustomIcon
			testID={check ? `action-sheet-set-${label}-checked` : `action-sheet-set-${label}-unchecked`}
			name={check ? 'checkbox-checked' : 'checkbox-unchecked'}
			size={20}
			color={check ? colors.fontHint : undefined}
		/>
	);
};

const RoomMembersView = (): ReactElement => {
	const { showActionSheet } = useActionSheet();
	const { colors } = useTheme();

	const { params } = useRoute<RouteProp<ModalStackParamList, 'RoomMembersView'>>();
	const navigation = useNavigation<NavigationProp<ModalStackParamList, 'RoomMembersView'>>();
	const { bottom } = useSafeAreaInsets();

	const latestSearchRequest = useRef(0);

	const { serverVersion, useRealName, user, loading } = useAppSelector(
		state => ({
			useRealName: state.settings.UI_Use_Real_Name,
			user: getUserSelector(state),
			serverVersion: state.server.version,
			loading: state.selectedUsers.loading
		}),
		shallowEqual
	);
	const isMasterDetail = useMasterDetail();

	useEffect(() => {
		sendLoadingEvent({ visible: loading });
	}, [loading]);

	const [state, updateState] = useReducer(
		(state: IRoomMembersViewState, newState: Partial<IRoomMembersViewState>) => ({ ...state, ...newState }),
		{
			isLoading: false,
			allUsers: true,
			filtering: '',
			members: [],
			room: params.room || ({} as TSubscriptionModel),
			end: false,
			roomRoles: undefined,
			filter: '',
			page: 0
		}
	);

	const teamPermissions: TSupportedPermissions[] = state.room.teamMain
		? ['edit-team-member', 'view-all-team-channels', 'view-all-teams']
		: [];

	const [
		muteUserPermission,
		setLeaderPermission,
		setOwnerPermission,
		setModeratorPermission,
		removeUserPermission,
		editTeamMemberPermission,
		viewAllTeamChannelsPermission,
		viewAllTeamsPermission
	] = usePermissions(['mute-user', 'set-leader', 'set-owner', 'set-moderator', 'remove-user', ...teamPermissions], params.rid);

	const fetchRoles = () => {
		if (isGroupChat(state.room)) {
			return;
		}
		if (
			muteUserPermission ||
			setLeaderPermission ||
			setOwnerPermission ||
			setModeratorPermission ||
			removeUserPermission ||
			editTeamMemberPermission ||
			viewAllTeamChannelsPermission ||
			viewAllTeamsPermission
		) {
			fetchRoomMembersRoles(state.room.t as any, state.room.rid, updateState);
		}
	};

	const fetchMembers = useCallback(
		async ({ refresh = false } = {}) => {
			const { members, isLoading, end, room, filter, allUsers } = state;
			const page = refresh ? 0 : state.page;
			const { t } = room;

			if (!refresh && (isLoading || end)) {
				return;
			}

			const requestId = ++latestSearchRequest.current;
			updateState({ isLoading: true });

			const type = allUsers ? 'all' : 'online';
			try {
				const membersResult = await getRoomMembers({
					rid: room.rid,
					roomType: t,
					type,
					filter,
					skip: PAGE_SIZE * page,
					limit: PAGE_SIZE,
					allUsers
				});

				if (requestId !== latestSearchRequest.current) {
					return;
				}

				updateState({
					...mergeMembersPage(refresh ? [] : members, membersResult, page),
					isLoading: false,
					page: page + 1
				});
			} catch (e) {
				log(e);
				if (requestId === latestSearchRequest.current) {
					updateState({ isLoading: false });
				}
			}
		},
		[state.isLoading, state.end, state.room.t, state.filter, state.page, state.allUsers]
	);

	const hasBlurred = useRef(false);
	const refreshMembersOnReturn = useEffectEvent(() => {
		if (hasBlurred.current) {
			hasBlurred.current = false;
			fetchMembers({ refresh: true });
		}
	});

	useEffect(() => {
		const unsubscribeBlur = navigation.addListener('blur', () => {
			hasBlurred.current = true;
		});
		const unsubscribeFocus = navigation.addListener('focus', () => refreshMembersOnReturn());

		return () => {
			unsubscribeBlur();
			unsubscribeFocus();
		};
	}, [navigation]);

	useEffect(() => {
		fetchRoles();
	}, [
		muteUserPermission,
		setLeaderPermission,
		setOwnerPermission,
		setModeratorPermission,
		removeUserPermission,
		editTeamMemberPermission,
		viewAllTeamChannelsPermission,
		viewAllTeamsPermission,
		state.room?.rid,
		state.room?.t
	]);

	useEffect(() => {
		fetchMembers();
	}, [state.filter, state.allUsers]);

	const debounceFilterChange = useDebounce((text: string) => {
		const trimmedFilter = text.trim();

		if (trimmedFilter === state.filter) {
			return;
		}

		if (!trimmedFilter) {
			latestSearchRequest.current += 1;
		}

		updateState({
			filter: trimmedFilter,
			page: 0,
			members: [],
			end: false,
			isLoading: false
		});
	}, 500);

	useLayoutEffect(() => {
		const subscription = params?.room?.observe && params.room.observe().subscribe(changes => updateState({ room: changes }));
		return () => subscription?.unsubscribe();
	}, []);

	useLayoutEffect(() => {
		const toggleStatus = (status: boolean) => {
			if (status === state.allUsers) {
				return;
			}
			latestSearchRequest.current += 1;
			// We only update 'allUsers'. 'filter' remains in state, so the next fetch uses both.
			updateState({ members: [], allUsers: status, end: false, page: 0, isLoading: false });
		};

		navigation.setOptions({
			title: I18n.t('Members'),
			...(hasNativeHeaderBar && {
				headerSearchBarOptions: { ...stackedSearchBarOptions({ onChangeText: debounceFilterChange }), hideNavigationBar: false }
			}),
			...headerRightActions([
				{
					label: I18n.t('Filter'),
					icon: 'filter',
					testID: 'room-members-view-filter',
					menu: [
						{
							label: I18n.t('Online'),
							checked: !state.allUsers,
							testID: 'room-members-view-toggle-status-online',
							onPress: () => toggleStatus(false)
						},
						{
							label: I18n.t('All'),
							checked: state.allUsers,
							testID: 'room-members-view-toggle-status-all',
							onPress: () => toggleStatus(true)
						}
					]
				}
			])
		});
	}, [navigation, debounceFilterChange, state.allUsers]);

	const getUserDisplayName = (user: TUserModel) => {
		const preferred = useRealName ? user.name : user.username;
		const fallback = useRealName ? user.username : user.name;
		return preferred || fallback || user._id;
	};

	const onPressUser = (selectedUser: TUserModel) => {
		const { room, roomRoles, members } = state;

		const options: TActionSheetOptionsItem[] = [
			{
				icon: 'message',
				title: I18n.t('Direct_message'),
				onPress: () => navToDirectMessage(selectedUser, isMasterDetail)
			}
		];

		// Owner
		if (setOwnerPermission) {
			const isOwner = fetchRole('owner', selectedUser, roomRoles);
			options.push({
				icon: 'shield-check',
				title: I18n.t('Owner'),
				onPress: () =>
					handleOwner(selectedUser, !isOwner, getUserDisplayName(selectedUser), room, () =>
						fetchRoomMembersRoles(room.t as TRoomType, room.rid, updateState)
					),
				right: () => <RightIcon check={isOwner} label='owner' />,
				testID: 'action-sheet-set-owner'
			});
		}

		// Leader
		if (setLeaderPermission) {
			const isLeader = fetchRole('leader', selectedUser, roomRoles);
			options.push({
				icon: 'shield-alt',
				title: I18n.t('Leader'),
				onPress: () =>
					handleLeader(selectedUser, !isLeader, room, getUserDisplayName(selectedUser), () =>
						fetchRoomMembersRoles(room.t as TRoomType, room.rid, updateState)
					),
				right: () => <RightIcon check={isLeader} label='leader' />,
				testID: 'action-sheet-set-leader'
			});
		}

		// Moderator
		if (setModeratorPermission) {
			const isModerator = fetchRole('moderator', selectedUser, roomRoles);
			options.push({
				icon: 'shield',
				title: I18n.t('Moderator'),
				onPress: () =>
					handleModerator(selectedUser, !isModerator, room, getUserDisplayName(selectedUser), () =>
						fetchRoomMembersRoles(room.t as TRoomType, room.rid, updateState)
					),
				right: () => <RightIcon check={isModerator} label='moderator' />,
				testID: 'action-sheet-set-moderator'
			});
		}

		if (muteUserPermission) {
			const { muted = [], ro: readOnly, unmuted = [] } = room;
			let userIsMuted = !!muted.find?.(m => m === selectedUser.username);
			let icon: TIconsName = userIsMuted ? 'mic' : 'mic-off';
			let title = I18n.t(userIsMuted ? 'Unmute' : 'Mute');
			if (compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '6.4.0')) {
				if (readOnly) {
					userIsMuted = !unmuted?.find?.(m => m === selectedUser.username);
				}
				icon = userIsMuted ? 'message' : 'message-disabled';
				title = I18n.t(userIsMuted ? 'Enable_writing_in_room' : 'Disable_writing_in_room');
			}
			selectedUser.muted = !!userIsMuted;
			options.push({
				icon,
				title,
				onPress: () => {
					showConfirmationAlert({
						message: I18n.t(`The_user_${userIsMuted ? 'will' : 'wont'}_be_able_to_type_in_roomName`, {
							roomName: getRoomTitle(room)
						}),
						confirmationText: title,
						onPress: () => handleMute(selectedUser, room.rid)
					});
				},
				testID: 'action-sheet-mute-user'
			});
		}

		// Ignore
		if (selectedUser._id !== user.id) {
			const { ignored } = room;
			const isIgnored = ignored?.includes?.(selectedUser._id);
			options.push({
				icon: 'ignore',
				title: I18n.t(isIgnored ? 'Unignore' : 'Ignore'),
				onPress: () => handleIgnore(selectedUser._id, !isIgnored, room.rid),
				testID: 'action-sheet-ignore-user'
			});
		}

		// Remove from team
		if (editTeamMemberPermission) {
			options.push({
				icon: 'logout',
				danger: true,
				title: I18n.t('Remove_from_Team'),
				onPress: () => handleRemoveFromTeam(selectedUser, updateState, room, members),
				testID: 'action-sheet-remove-from-team'
			});
		}

		// Remove from room
		if (removeUserPermission && !room.teamMain) {
			options.push({
				icon: 'logout',
				title: I18n.t('Remove_from_room'),
				danger: true,
				onPress: () => {
					showConfirmationAlert({
						message: I18n.t('The_user_will_be_removed_from_s', { s: getRoomTitle(room) }),
						confirmationText: I18n.t('Yes_remove_user'),
						onPress: () => {
							handleRemoveUserFromRoom(selectedUser, room, () =>
								updateState({
									members: members.filter(member => member._id !== selectedUser._id)
								})
							);
						}
					});
				},
				testID: 'action-sheet-remove-from-room'
			});
		}

		showActionSheet({
			options,
			hasCancel: true
		});
	};

	return (
		<SafeAreaView testID='room-members-view'>
			<FlatList
				data={state.members}
				contentInsetAdjustmentBehavior={nativeHeaderContentInset}
				renderItem={({ item, index }) => (
					<UserItem
						name={getUserDisplayName(item)}
						username={item.username}
						onPress={() => onPressUser(item)}
						testID={`room-members-view-item-${item.username}`}
						style={{ backgroundColor: colors.surfaceLight }}
						isFirst={index === 0}
						isLast={index === state.members.length - 1}
					/>
				)}
				style={[styles.list, { backgroundColor: colors.surfaceTint }]}
				contentContainerStyle={{ flexGrow: 1, paddingBottom: bottom }}
				keyExtractor={item => item._id}
				ItemSeparatorComponent={RowSeparator}
				ListHeaderComponent={
					<>
						<ActionsSection
							joined={params.joined as boolean}
							rid={state.room.rid}
							t={state.room.t}
							abacAttributes={state.room.abacAttributes}
						/>
						{hasNativeHeaderBar ? null : (
							<SearchBox onChangeText={text => debounceFilterChange(text)} testID='room-members-view-search' />
						)}
					</>
				}
				ListFooterComponent={() => (state.isLoading ? <ActivityIndicator /> : null)}
				onEndReachedThreshold={0.1}
				onEndReached={() => fetchMembers()}
				ListEmptyComponent={() =>
					state.end ? (
						<Text style={[styles.noResult, { color: colors.fontTitlesLabels }]}>{I18n.t('No_members_found')}</Text>
					) : null
				}
				{...scrollPersistTaps}
			/>
		</SafeAreaView>
	);
};

export default RoomMembersView;
