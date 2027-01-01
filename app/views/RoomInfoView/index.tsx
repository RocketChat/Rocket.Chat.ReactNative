import { type CompositeNavigationProp, type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import uniq from 'lodash/uniq';
import isEmpty from 'lodash/isEmpty';
import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { type Subscription } from 'rxjs';
import UAParser from 'ua-parser-js';
import { shallowEqual } from 'react-redux';

import { headerLeftCloseModal, headerRightActions } from '~/lib/methods/helpers/navigation/headerActions';
import SafeAreaView from '~/containers/SafeAreaView';
import { type ISubscription, SubscriptionType } from '~/definitions/ISubscription';
import { type IUser } from '~/definitions/IUser';
import I18n from '~/i18n';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { getUidDirectMessage } from '~/lib/methods/helpers/getUidDirectMessage';
import { hasPermission } from '~/lib/methods/helpers/hasPermission';
import { goRoom } from '~/lib/methods/helpers/goRoom';
import { handleIgnore } from '~/lib/methods/helpers/handleIgnore';
import log, { events, logEvent } from '~/lib/methods/helpers/log';
import { getRoomInfo, getUserInfo, getVisitorInfo, toggleBlockUser } from '~/lib/services/restApi';
import { createDirectMessage } from '~/lib/methods/createDirectMessage';
import { type MasterDetailInsideStackParamList } from '~/stacks/MasterDetailStack/types';
import { type ChatsStackParamList } from '~/stacks/types';
import { useTheme } from '~/theme';
import RoomInfoButtons from './components/RoomInfoButtons';
import RoomInfoViewAvatar from './components/RoomInfoViewAvatar';
import RoomInfoViewBody from './components/RoomInfoViewBody';
import RoomInfoViewTitle from './components/RoomInfoViewTitle';
import styles from './styles';
import { emitErrorCreateDirectMessage } from '~/lib/methods/helpers/emitErrorCreateDirectMessage';
import Navigation from '~/lib/navigation/appNavigation';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';

type TRoomInfoViewNavigationProp = CompositeNavigationProp<
	NativeStackNavigationProp<ChatsStackParamList, 'RoomInfoView'>,
	NativeStackNavigationProp<MasterDetailInsideStackParamList>
>;

type TRoomInfoViewRouteProp = RouteProp<ChatsStackParamList, 'RoomInfoView'>;

const fetchVisitorWithUserAgent = async (visitorId: string) => {
	const result = await getVisitorInfo(visitorId);
	if (!result.success) return;
	const { visitor } = result;
	const params: { os?: string; browser?: string } = {};
	if (visitor.userAgent) {
		const ua = new UAParser();
		ua.setUA(visitor.userAgent);
		params.os = `${ua.getOS().name} ${ua.getOS().version}`;
		params.browser = `${ua.getBrowser().name} ${ua.getBrowser().version}`;
	}
	return { ...visitor, ...params };
};

const RoomInfoView = (): ReactElement => {
	const {
		params: { rid, t, fromRid, member, room: roomParam, showCloseModal, itsMe }
	} = useRoute<TRoomInfoViewRouteProp>();
	const { addListener, setOptions, navigate, dispatch } = useNavigation<TRoomInfoViewNavigationProp>();

	const [room, setRoom] = useState(roomParam || ({ rid, t } as ISubscription));
	const [roomFromRid, setRoomFromRid] = useState<ISubscription | undefined>();
	const [roomUserData, setRoomUserData] = useState(member || {});
	const [showEdit, setShowEdit] = useState(false);

	const roomType = room?.t || t;
	const isDirect = roomType === SubscriptionType.DIRECT;
	const isLivechat = roomType === SubscriptionType.OMNICHANNEL;

	const subscription = useRef<Subscription | undefined>(undefined);

	const {
		subscribedRoom,
		usersRoles,
		roles,
		serverVersion,
		// permissions
		editRoomPermission,
		editOmnichannelContact,
		editLivechatRoomCustomfields
	} = useAppSelector(
		state => ({
			subscribedRoom: state.room.subscribedRoom,
			roles: state.roles,
			usersRoles: state.usersRoles,
			serverVersion: state.server.version,
			// permissions
			editRoomPermission: state.permissions['edit-room'],
			editOmnichannelContact: state.permissions['edit-omnichannel-contact'],
			editLivechatRoomCustomfields: state.permissions['edit-livechat-room-customfields']
		}),
		shallowEqual
	);
	const isMasterDetail = useMasterDetail();

	const roomUserId = isDirect ? getUidDirectMessage({ ...(room || { rid, t }), itsMe }) : undefined;
	const activeUserStatus = useAppSelector(state => (roomUserId ? state.activeUsers[roomUserId] : undefined), shallowEqual);
	const userStatus = activeUserStatus || roomUserData;

	const { colors } = useTheme();

	const setHeader = (canEdit?: boolean) => {
		const editAction = {
			label: I18n.t('Room_Info_Edit'),
			icon: 'edit' as const,
			testID: 'room-info-view-edit-button',
			onPress: () => {
				if (!room) return;
				logEvent(events[`RI_GO_${isLivechat ? 'LIVECHAT' : 'RI'}_EDIT`]);
				const navigationProps = { room, roomUser };
				if (isLivechat) navigate('LivechatEditView', navigationProps);
				else navigate('RoomInfoEditView', { rid, ...navigationProps });
			}
		};
		setOptions({
			...(showCloseModal ? headerLeftCloseModal({ dispatch }) : { headerLeft: undefined }),
			title: isDirect ? I18n.t('User_Info') : I18n.t('Room_Info'),
			...headerRightActions(canEdit ? [editAction] : [])
		});
	};

	const loadVisitor = async () => {
		const visitorId = room?.visitor?._id;
		if (!visitorId) return;
		try {
			const visitor = await fetchVisitorWithUserAgent(visitorId);
			if (visitor) {
				setRoomUserData(visitor);
				setHeader();
			}
		} catch (error) {
			// Do nothing
		}
	};

	const parseRoles = (roleArray: string[]) => roleArray.map(role => roles[role]);

	const handleRoles = (user: Pick<IUser, 'username' | 'roles'>) => {
		const rrr = (() => {
			const userRoles = usersRoles.find(u => u?.username === user.username);
			let r: string[] = [];
			if (userRoles?.roles?.length) r = userRoles.roles;
			if (user.roles?.length) r = [...r, ...user.roles];
			return uniq(r);
		})();
		if (rrr.length) {
			const parsedRoles = parseRoles(rrr);
			return parsedRoles;
		}
	};

	const roomUser = isDirect ? { ...roomUserData, roles: handleRoles(roomUserData) } : roomUserData;

	// member may arrive without _id (RoomActionsView forwards it before its own fetch resolves)
	const resolveRoomUserId = (r?: ISubscription) => {
		if (roomUser._id) return roomUser._id;
		const derived = getUidDirectMessage({ ...(r || { rid, t }), itsMe });
		return derived && derived !== r?.rid ? derived : undefined;
	};

	const loadUser = async () => {
		if (roomUserData._id) {
			return;
		}
		const roomOrParams = room || { rid, t };
		try {
			const roomUserId = getUidDirectMessage({ ...roomOrParams, itsMe });
			const result = await getUserInfo(roomUserId);
			if (result.success) {
				setRoomUserData({ ...roomUserData, ...result.user });
			}
		} catch {
			// do nothing
		}
	};

	const loadRoom = async () => {
		const permissionToEdit = isLivechat ? [editOmnichannelContact, editLivechatRoomCustomfields] : [editRoomPermission];
		const permissions = await hasPermission(permissionToEdit, rid);
		const canEdit = permissions.some(Boolean);
		const subRoom = await getSubscriptionByRoomId(rid);
		if (!subRoom && isDirect && fromRid) {
			const roomFromRid = await getSubscriptionByRoomId(fromRid);
			if (roomFromRid?.observe) {
				const sub = roomFromRid.observe();
				subscription.current = sub.subscribe(changes => {
					setRoomFromRid(changes.asPlain());
				});
			}
		} else if (subRoom?.observe) {
			const sub = subRoom.observe();
			subscription.current = sub.subscribe(changes => {
				setRoom(changes.asPlain());
				setHeader(roomType === SubscriptionType.DIRECT ? false : canEdit);
			});
		} else {
			try {
				if (!isDirect) {
					const result = await getRoomInfo(rid);
					if (result.success) setRoom({ ...room, ...(result.room as unknown as ISubscription) });
				}
			} catch (e) {
				log(e);
			}
		}
		setShowEdit(canEdit);
		setHeader(roomType === SubscriptionType.DIRECT ? false : canEdit);
	};

	// Prevents from flashing RoomInfoView on the header title before fetching actual room data
	useLayoutEffect(() => {
		setHeader(false);
	}, []);

	useEffect(() => {
		const listener = addListener('focus', () => (isLivechat ? loadVisitor() : null));
		return () => listener();
	}, []);

	useEffect(
		() => () => {
			subscription.current?.unsubscribe();
		},
		[]
	);

	useEffect(() => {
		loadRoom();
		if (isDirect) loadUser();
	}, []);

	const createDirect = async (): Promise<void | ISubscription> => {
		if (!isEmpty(member)) return;
		const result = await createDirectMessage(roomUser.username);
		if (!result?.success || !result.room?._id) {
			throw new Error('Failed to create direct message');
		}
		return { ...roomUser, rid: result.room._id };
	};

	const handleGoRoom = (r?: ISubscription) => {
		logEvent(events.RI_GO_ROOM_USER);
		const params = {
			rid: r?.rid,
			name: getRoomTitle(r),
			t: roomType,
			roomUserId: getUidDirectMessage(r)
		};

		if (r?.rid) {
			if (r.rid === subscribedRoom) {
				Navigation.popToRoom(isMasterDetail);
				return;
			}
			goRoom({ item: params, isMasterDetail });
		}
	};

	const handleCreateDirectMessage = async () => {
		try {
			let r = room;
			if (isDirect) {
				const direct = await createDirect();
				if (direct) r = direct;
			}
			handleGoRoom(r);
		} catch (e: any) {
			emitErrorCreateDirectMessage(e?.data ?? e);
		}
	};

	const handleBlockUser = async () => {
		const r = roomFromRid || room;
		const userBlocked = resolveRoomUserId(r);
		const blocker = r?.blocker;
		if (!r?.rid || !userBlocked) return;
		logEvent(events.RI_TOGGLE_BLOCK_USER);
		try {
			await toggleBlockUser(r.rid, userBlocked, !blocker);
			const updatedRoom = { ...r, blocker: !blocker };
			if (roomFromRid) {
				setRoomFromRid(updatedRoom);
			} else {
				setRoom(updatedRoom);
			}
		} catch (e) {
			log(e);
		}
	};

	const handleIgnoreUser = async () => {
		const r = roomFromRid || room;
		const userId = resolveRoomUserId(r);
		if (!r?.rid || !userId) return;
		const isIgnored = r?.ignored?.includes?.(userId);
		const shouldIgnore = !isIgnored;
		const success = await handleIgnore(userId, shouldIgnore, r?.rid);
		if (success) {
			const currentIgnored = r?.ignored || [];
			const updatedIgnored = shouldIgnore ? [...currentIgnored, userId] : currentIgnored.filter((id: string) => id !== userId);
			const updatedRoom = { ...r, ignored: updatedIgnored };
			if (roomFromRid) {
				setRoomFromRid(updatedRoom);
			} else {
				setRoom(updatedRoom);
			}
		}
	};

	const handleReportUser = () => {
		navigate('ReportUserView', {
			name: roomUser?.name,
			userId: resolveRoomUserId(room),
			username: roomUser.username
		});
	};

	const backgroundColor = screenBackgroundColor(colors, 'surfaceRoom');

	return (
		<ScrollView
			contentInsetAdjustmentBehavior={nativeHeaderContentInset}
			style={[styles.scroll, { backgroundColor }]}
			contentContainerStyle={{ paddingBottom: 30 }}>
			<SafeAreaView style={{ backgroundColor }} testID='room-info-view'>
				<View style={[styles.avatarContainer, { backgroundColor: screenBackgroundColor(colors, 'surfaceHover') }]}>
					<RoomInfoViewAvatar
						username={room?.name || roomUser.username}
						rid={room?.rid}
						handleEditAvatar={() => navigate('ChangeAvatarView', { titleHeader: I18n.t('Room_Info'), room, t, context: 'room' })}
						showEdit={showEdit}
						type={t}
					/>
					<RoomInfoViewTitle
						type={t}
						room={room || roomUser}
						name={roomUser?.name}
						username={roomUser?.username}
						userId={roomUser?._id}
						status={userStatus?.status}
						statusText={userStatus?.statusText}
						statusExpiresAt={userStatus?.statusExpiresAt}
					/>
					<RoomInfoButtons
						rid={room?.rid || rid}
						fromRid={fromRid}
						handleBlockUser={handleBlockUser}
						handleCreateDirectMessage={handleCreateDirectMessage}
						handleIgnoreUser={handleIgnoreUser}
						handleReportUser={handleReportUser}
						isDirect={isDirect}
						room={room || roomUser}
						roomUserId={roomUser?._id || roomUserId}
						roomFromRid={roomFromRid}
						serverVersion={serverVersion}
						itsMe={itsMe}
					/>
				</View>
				<RoomInfoViewBody isDirect={isDirect} room={room} roomUser={roomUser} />
			</SafeAreaView>
		</ScrollView>
	);
};

export default RoomInfoView;
