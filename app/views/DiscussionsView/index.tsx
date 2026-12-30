import { type Dispatch, type SetStateAction, useEffect, useLayoutEffect, useRef, useState } from 'react';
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

interface IPaginationState {
	offset: number;
	total: number;
	loading: boolean;
	hasMore: boolean;
	pendingLoadMore: boolean;
	requestId: number;
}

interface ILoadDiscussionsPageParams {
	roomId: string;
	offset: number;
	text: string;
	modeState: IPaginationState;
	setItems: Dispatch<SetStateAction<IMessageFromServer[]>>;
	setLoading: Dispatch<SetStateAction<boolean>>;
	isActive: () => boolean;
}

const createPaginationState = (loading = false): IPaginationState => ({
	offset: 0,
	total: 0,
	loading,
	hasMore: false,
	pendingLoadMore: false,
	requestId: 0
});

const resetPaginationState = (state: IPaginationState, loading: boolean) => {
	state.offset = 0;
	state.total = 0;
	state.loading = loading;
	state.hasMore = false;
	state.pendingLoadMore = false;
	state.requestId += 1;
};

const mergeDiscussions = (existing: IMessageFromServer[], incoming: IMessageFromServer[]): IMessageFromServer[] => {
	if (!existing.length) {
		return incoming;
	}
	const seenIds = new Set(existing.map(item => item._id));
	const uniqueIncoming = incoming.filter(item => {
		if (seenIds.has(item._id)) {
			return false;
		}
		seenIds.add(item._id);
		return true;
	});
	return [...existing, ...uniqueIncoming];
};

const loadDiscussionsPage = async ({
	roomId,
	offset,
	text,
	modeState,
	setItems,
	setLoading,
	isActive
}: ILoadDiscussionsPageParams) => {
	modeState.requestId += 1;
	const { requestId } = modeState;
	modeState.loading = true;
	setLoading(true);

	const isStale = () => !isActive() || requestId !== modeState.requestId;

	try {
		const result = await getDiscussions({
			roomId,
			offset,
			count: API_FETCH_COUNT,
			text
		});
		if (isStale()) {
			return;
		}
		if (result.success) {
			const nextOffset = offset + result.count;
			modeState.offset = nextOffset;
			modeState.total = result.total;
			modeState.hasMore = result.count > 0 && nextOffset < result.total;
			setItems(prevState => (offset === 0 ? result.messages : mergeDiscussions(prevState, result.messages)));
			if (modeState.pendingLoadMore && modeState.hasMore) {
				modeState.pendingLoadMore = false;
				await loadDiscussionsPage({ roomId, offset: modeState.offset, text, modeState, setItems, setLoading, isActive });
				return;
			}
		}
		modeState.pendingLoadMore = false;
		modeState.loading = false;
		setLoading(false);
	} catch (e) {
		log(e);
		if (isStale()) {
			return;
		}
		modeState.pendingLoadMore = false;
		modeState.loading = false;
		setLoading(false);
	}
};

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

	const [browseLoading, setBrowseLoading] = useState(true);
	const [searchLoading, setSearchLoading] = useState(false);
	const [discussions, setDiscussions] = useState<IMessageFromServer[]>([]);
	const [search, setSearch] = useState<IMessageFromServer[]>([]);
	const [isSearching, setIsSearching] = useState(false);

	const isSearchingRef = useRef(false);
	const isMountedRef = useRef(true);
	const searchText = useRef('');
	const browseState = useRef<IPaginationState>(createPaginationState(true));
	const searchState = useRef<IPaginationState>(createPaginationState(false));
	const searchBarRef = useRef<SearchBarCommands>(null);

	const { colors } = useTheme();

	const fetchBrowsePage = (offset: number) =>
		loadDiscussionsPage({
			roomId: rid,
			offset,
			text: '',
			modeState: browseState.current,
			setItems: setDiscussions,
			setLoading: setBrowseLoading,
			isActive: () => isMountedRef.current
		});

	const fetchSearchPage = (offset: number, query: string) =>
		loadDiscussionsPage({
			roomId: rid,
			offset,
			text: query,
			modeState: searchState.current,
			setItems: setSearch,
			setLoading: setSearchLoading,
			isActive: () => isMountedRef.current && isSearchingRef.current
		});

	const debouncedSearch = useDebounce((text: string) => {
		if (!isSearchingRef.current) {
			return;
		}
		fetchSearchPage(0, text);
	}, textInputDebounceTime);

	const onSearchChangeText = (text: string) => {
		if (!isSearchingRef.current) {
			if (!text) {
				return;
			}
			isSearchingRef.current = true;
			setIsSearching(true);
		}
		searchText.current = text;
		resetPaginationState(searchState.current, true);
		setSearch([]);
		setSearchLoading(true);
		debouncedSearch(text);
	};

	const onCancelSearchPress = () => {
		debouncedSearch.cancel();
		isSearchingRef.current = false;
		searchText.current = '';
		resetPaginationState(searchState.current, false);
		setIsSearching(false);
		setSearch([]);
		setSearchLoading(false);
	};

	const onSearchPress = () => {
		isSearchingRef.current = true;
		setIsSearching(true);
	};

	const handleEndReached = () => {
		const isSearch = isSearchingRef.current;
		const modeState = isSearch ? searchState.current : browseState.current;
		if (modeState.loading) {
			modeState.pendingLoadMore = true;
			return;
		}
		if (!modeState.hasMore) {
			return;
		}
		if (isSearch) {
			fetchSearchPage(modeState.offset, searchText.current);
			return;
		}
		fetchBrowsePage(modeState.offset);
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
		isMountedRef.current = true;
		fetchBrowsePage(0);
		return () => {
			isMountedRef.current = false;
			debouncedSearch.cancel();
		};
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

	if (!isSearching && !discussions?.length) {
		return <BackgroundContainer loading={browseLoading} text={I18n.t('No_discussions')} />;
	}

	const activeLoading = isSearching ? searchLoading : browseLoading;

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
				onEndReached={handleEndReached}
				ItemSeparatorComponent={List.Separator}
				ListFooterComponent={activeLoading ? <ActivityIndicator /> : undefined}
				scrollIndicatorInsets={{ right: 1 }}
			/>
		</SafeAreaView>
	);
};

export default DiscussionsView;
