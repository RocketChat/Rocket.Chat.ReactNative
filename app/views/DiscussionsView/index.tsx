import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { type NativeStackNavigationOptions, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { useScrollBottomInset } from '~/lib/hooks/useScrollBottomInset';
import { type SearchBarCommands } from 'react-native-screens';

import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import { type IMessageFromServer } from '~/definitions/IMessage';
import { type TThreadModel } from '~/definitions/IThread';
import { type ChatsStackParamList } from '~/stacks/types';
import ActivityIndicator from '~/containers/ActivityIndicator';
import I18n from '~/i18n';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';
import { headerLeftCloseModal } from '~/lib/methods/helpers/navigation/headerActions';
import { searchHeaderOptions } from '~/lib/methods/helpers/navigation/searchHeaderOptions';
import log from '~/lib/methods/helpers/log';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import SafeAreaView from '~/containers/SafeAreaView';
import * as List from '~/containers/List';
import BackgroundContainer from '~/containers/BackgroundContainer';
import { useTheme } from '~/theme';
import Item from './Item';
import { getDiscussions } from '~/lib/services/restApi';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { goRoom } from '~/lib/methods/helpers/goRoom';

const API_FETCH_COUNT = 50;

const styles = StyleSheet.create({
	contentContainer: {
		marginBottom: 30
	}
});

const DiscussionsView = () => {
	const navigation = useNavigation<NativeStackNavigationProp<ChatsStackParamList, 'DiscussionsView'>>();
	const route = useRoute<RouteProp<ChatsStackParamList, 'DiscussionsView'>>();
	const bottom = useScrollBottomInset();

	const rid = route.params?.rid;
	const t = route.params?.t;

	const baseUrl = useAppSelector(state => state.server?.server);
	const isMasterDetail = useMasterDetail();

	const [loading, setLoading] = useState(true);
	const [discussions, setDiscussions] = useState<IMessageFromServer[]>([]);
	const [search, setSearch] = useState<IMessageFromServer[]>([]);
	const [isSearching, setIsSearching] = useState(false);
	const total = useRef(0);
	const searchText = useRef('');
	const offset = useRef(0);
	const searchBarRef = useRef<SearchBarCommands>(null);

	const { colors } = useTheme();

	const fetchDiscussions = async () => {
		try {
			const result = await getDiscussions({
				roomId: rid,
				offset: offset.current,
				count: API_FETCH_COUNT,
				text: searchText.current
			});

			if (result.success) {
				offset.current += result.count;
				total.current = result.total;
				if (isSearching) {
					setSearch(prevState => (offset.current ? [...prevState, ...result.messages] : result.messages));
				} else {
					setDiscussions(result.messages);
				}
			}
			setLoading(false);
		} catch (e) {
			log(e);
			setLoading(false);
		}
	};

	const load = () => {
		if (loading) {
			return;
		}
		setLoading(true);
		fetchDiscussions();
	};

	const onSearchChangeText = useDebounce((text: string) => {
		setSearch([]);
		searchText.current = text;
		offset.current = 0;
		load();
	}, textInputDebounceTime);

	const onCancelSearchPress = () => {
		setIsSearching(false);
		setSearch([]);
		searchText.current = '';
		offset.current = 0;
	};

	const onSearchPress = () => {
		setIsSearching(true);
	};

	const setHeader = (): NativeStackNavigationOptions =>
		searchHeaderOptions({
			isSearching,
			searchBarRef,
			onSearchPress,
			onChangeText: onSearchChangeText,
			onCancel: onCancelSearchPress,
			testIDPrefix: 'discussion-messages-view',
			options: {
				headerTitle: I18n.t('Discussions'),
				...(isMasterDetail ? headerLeftCloseModal(navigation) : { headerLeft: undefined })
			}
		});

	useEffect(() => {
		fetchDiscussions();
	}, []);

	useLayoutEffect(() => {
		const options = setHeader();
		navigation.setOptions(options);
	}, [navigation, isSearching, isMasterDetail]);

	const onDiscussionPress = (item: TThreadModel) => {
		if (item.drid && item.t) {
			goRoom({
				item: {
					rid: item.drid,
					prid: item.rid,
					name: item.msg,
					t
				},
				isMasterDetail
			});
		}
	};

	const renderItem = ({ item }: { item: IMessageFromServer }) => (
		<Item
			{...{
				item,
				baseUrl
			}}
			onPress={onDiscussionPress}
		/>
	);

	if (!discussions?.length) {
		return <BackgroundContainer loading={loading} text={I18n.t('No_discussions')} />;
	}

	return (
		<SafeAreaView testID='discussions-view'>
			<FlatList
				data={isSearching ? search : discussions}
				renderItem={renderItem}
				keyExtractor={(item: any) => item._id}
				style={{ backgroundColor: screenBackgroundColor(colors, 'surfaceRoom') }}
				contentContainerStyle={[styles.contentContainer, { paddingBottom: bottom }]}
				onEndReachedThreshold={0.5}
				removeClippedSubviews={isIOS}
				contentInsetAdjustmentBehavior={nativeHeaderContentInset}
				onEndReached={() => isSearching && offset.current < total.current && load()}
				ItemSeparatorComponent={List.Separator}
				ListFooterComponent={loading ? <ActivityIndicator /> : undefined}
				scrollIndicatorInsets={{ right: 1 }}
			/>
		</SafeAreaView>
	);
};

export default DiscussionsView;
