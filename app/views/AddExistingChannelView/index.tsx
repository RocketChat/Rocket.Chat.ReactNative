import { useEffect, useLayoutEffect, useState } from 'react';
import { type NativeStackNavigationOptions, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { FlatList } from 'react-native';
import { Q } from '@nozbe/watermelondb';
import { useScrollBottomInset } from '~/lib/hooks/useScrollBottomInset';

import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import database from '~/lib/database';
import I18n from '~/i18n';
import log, { events, logEvent } from '~/lib/methods/helpers/log';
import SearchBox from '~/containers/SearchBox';
import { headerLeftCloseModal, headerRightActions } from '~/lib/methods/helpers/navigation/headerActions';
import { useTheme } from '~/theme';
import SafeAreaView from '~/containers/SafeAreaView';
import { sendLoadingEvent } from '~/containers/Loading';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import { type ChatsStackParamList } from '~/stacks/types';
import { type TSubscriptionModel, SubscriptionType } from '~/definitions/ISubscription';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { hasPermission } from '~/lib/methods/helpers/hasPermission';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import { addRoomsToTeam } from '~/lib/services/restApi';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import Navigation from '~/lib/navigation/appNavigation';
import RowSeparator from '~/containers/NativeListRow/components/Separator';
import { useListBackgroundColor } from '~/containers/NativeListRow/hooks/useListBackgroundColor';
import ChannelItem from './ChannelItem';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';

type TNavigation = NativeStackNavigationProp<ChatsStackParamList, 'AddExistingChannelView'>;
type TRoute = RouteProp<ChatsStackParamList, 'AddExistingChannelView'>;

const QUERY_SIZE = 50;

const AddExistingChannelView = () => {
	const [channels, setChannels] = useState<TSubscriptionModel[]>([]);
	const [selected, setSelected] = useState<string[]>([]);

	const { colors } = useTheme();
	const listBackgroundColor = useListBackgroundColor(colors.surfaceRoom);

	const navigation = useNavigation<TNavigation>();
	const {
		params: { teamId }
	} = useRoute<TRoute>();
	const bottom = useScrollBottomInset();

	const { serverVersion, addTeamChannelPermission, moveRoomToTeamPermission } = useAppSelector(state => ({
		serverVersion: state.server.version,
		addTeamChannelPermission: state.permissions['add-team-channel'],
		moveRoomToTeamPermission: state.permissions['move-room-to-team']
	}));
	const isMasterDetail = useMasterDetail();

	const isChecked = (rid: string) => selected.includes(rid);

	const toggleChannel = (rid: string) => {
		if (!isChecked(rid)) {
			logEvent(events.AEC_ADD_CHANNEL);
			setSelected([...selected, rid]);
		} else {
			logEvent(events.AEC_REMOVE_CHANNEL);
			const filterSelected = selected.filter(el => el !== rid);
			setSelected(filterSelected);
		}
	};

	const submit = async () => {
		sendLoadingEvent({ visible: true });
		try {
			logEvent(events.CT_ADD_ROOM_TO_TEAM);
			const result = await addRoomsToTeam({ rooms: selected, teamId });
			if (result.success) {
				sendLoadingEvent({ visible: false });
				Navigation.resetTo();
			}
		} catch (e: any) {
			logEvent(events.CT_ADD_ROOM_TO_TEAM_F);
			showErrorAlert(I18n.t(e.data.error), I18n.t('Add_Existing_Channel'), () => {});
			sendLoadingEvent({ visible: false });
		}
	};

	const setHeader = () => {
		const options: NativeStackNavigationOptions = {
			headerTitle: I18n.t('Add_Existing_Channel'),
			...headerRightActions(
				selected.length > 0 ? [{ label: I18n.t('Next'), testID: 'add-existing-channel-view-submit', onPress: submit }] : []
			)
		};

		if (isMasterDetail) {
			Object.assign(options, headerLeftCloseModal(navigation));
		}

		navigation.setOptions(options);
	};

	const hasCreatePermission = async (id: string) => {
		if (compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '7.0.0')) {
			const result = await hasPermission([moveRoomToTeamPermission], id);
			return result[0];
		}
		const result = await hasPermission([addTeamChannelPermission], id);
		return result[0];
	};

	const query = async (stringToSearch = '') => {
		try {
			const db = database.active;
			const channels = await db
				.get('subscriptions')
				.query(
					Q.where('team_id', ''),
					Q.where('t', Q.oneOf(['c', 'p'])),
					Q.where('name', Q.like(`%${stringToSearch}%`)),
					Q.take(QUERY_SIZE),
					Q.sortBy('room_updated_at', Q.desc)
				)
				.fetch();

			const asyncFilter = async (channelsArray: TSubscriptionModel[]) => {
				const results = await Promise.all(
					channelsArray.map(async channel => {
						if (channel.prid) {
							return false;
						}
						const result = await hasCreatePermission(channel.rid);
						return result;
					})
				);

				return channelsArray.filter((_v: any, index: number) => results[index]);
			};
			const channelFiltered = await asyncFilter(channels);
			setChannels(channelFiltered);
		} catch (e) {
			log(e);
		}
	};

	useLayoutEffect(() => {
		setHeader();
	}, [selected.length, isMasterDetail]);

	useEffect(() => {
		query();
	}, []);

	const onSearchChangeText = useDebounce((text: string) => {
		query(text);
	}, textInputDebounceTime);

	return (
		<SafeAreaView testID='add-existing-channel-view'>
			<FlatList
				contentInsetAdjustmentBehavior={nativeHeaderContentInset}
				data={channels}
				extraData={channels}
				keyExtractor={item => item.id}
				ListHeaderComponent={
					<SearchBox onChangeText={(text: string) => onSearchChangeText(text)} testID='add-existing-channel-view-search' />
				}
				renderItem={({ item, index }: { item: TSubscriptionModel; index: number }) => {
					// TODO: reuse logic inside RoomTypeIcon
					const icon = item.t === SubscriptionType.GROUP && !item?.teamId ? 'channel-private' : 'channel-public';
					return (
						<ChannelItem
							title={getRoomTitle(item)}
							icon={icon}
							isChecked={isChecked(item.rid)}
							onPress={() => toggleChannel(item.rid)}
							testID={`add-existing-channel-view-item-${item.name}`}
							isFirst={index === 0}
							isLast={index === channels.length - 1}
						/>
					);
				}}
				ItemSeparatorComponent={RowSeparator}
				style={{ backgroundColor: listBackgroundColor }}
				contentContainerStyle={{ paddingBottom: bottom }}
				keyboardShouldPersistTaps='always'
			/>
		</SafeAreaView>
	);
};

export default AddExistingChannelView;
