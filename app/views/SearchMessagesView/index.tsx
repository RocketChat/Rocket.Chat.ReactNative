import { type NativeStackNavigationOptions, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { type CompositeNavigationProp, type RouteProp } from '@react-navigation/core';
import { FlatList, Text, View } from 'react-native';
import { Q } from '@nozbe/watermelondb';
import { connect } from 'react-redux';
import { dequal } from 'dequal';
import { type EdgeInsets } from 'react-native-safe-area-context';
import { Component } from 'react';
import parse from 'url-parse';

import { withSafeAreaInsets } from '~/lib/hooks/withSafeAreaInsets';
import { FormTextInput } from '~/containers/TextInput/FormTextInput';
import ActivityIndicator from '~/containers/ActivityIndicator';
import Markdown from '~/containers/markdown';
import Message from '~/containers/message';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { A11yGateProvider } from '~/containers/message/stores/A11yGate';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import I18n from '~/i18n';
import log from '~/lib/methods/helpers/log';
import { themes } from '~/lib/constants/colors';
import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import { type TSupportedThemes, withTheme } from '~/theme';
import { getUserSelector } from '~/selectors/login';
import SafeAreaView from '~/containers/SafeAreaView';
import { headerLeftCloseModal } from '~/lib/methods/helpers/navigation/headerActions';
import database from '~/lib/database';
import { sanitizeLikeString } from '~/lib/database/utils';
import getThreadName from '~/lib/methods/getThreadName';
import styles from './styles';
import { type InsideStackParamList, type ChatsStackParamList } from '~/stacks/types';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { debounce } from '~/lib/methods/helpers/debounce';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { type IMessageFromServer, type TMessageModel } from '~/definitions/IMessage';
import { type IUser } from '~/definitions/IUser';
import { type IUrl } from '~/definitions/IUrl';
import { type IAttachment } from '~/definitions/IAttachment';
import { type IRoomInfoParam } from '~/definitions/IRoom';
import { SubscriptionType } from '~/definitions/ISubscription';
import { searchMessages } from '~/lib/services/restApi';
import { type TNavigation } from '~/stacks/stackType';
import Navigation from '~/lib/navigation/appNavigation';
import { withMasterDetail } from '~/lib/hooks/useMasterDetail';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';
import NativeHeaderSpacer from '~/containers/NativeHeaderSpacer';

const QUERY_SIZE = 50;

interface ISearchMessagesViewState {
	loading: boolean;
	messages: (IMessageFromServer | TMessageModel)[];
	searchText: string;
}

interface INavigationOption {
	navigation: CompositeNavigationProp<
		NativeStackNavigationProp<ChatsStackParamList, 'SearchMessagesView'>,
		NativeStackNavigationProp<InsideStackParamList & TNavigation>
	>;
	route: RouteProp<ChatsStackParamList, 'SearchMessagesView'>;
}

interface ISearchMessagesViewProps extends INavigationOption {
	user: IUser;
	serverVersion: string;
	theme: TSupportedThemes;
	isMasterDetail: boolean;
	insets: EdgeInsets;
}
class SearchMessagesView extends Component<ISearchMessagesViewProps, ISearchMessagesViewState> {
	private offset: number;

	private searchId: number;

	private rid: string;

	private t: SubscriptionType;

	private encrypted: boolean | undefined;

	static navigationOptions = ({ navigation, route }: INavigationOption) => {
		const options: NativeStackNavigationOptions = {
			title: I18n.t('Search')
		};
		const showCloseModal = route.params?.showCloseModal;
		if (showCloseModal) {
			Object.assign(options, headerLeftCloseModal(navigation));
		}
		return options;
	};

	constructor(props: ISearchMessagesViewProps) {
		super(props);
		this.state = {
			loading: false,
			messages: [],
			searchText: ''
		};
		this.offset = 0;
		this.searchId = 0;
		this.rid = props.route.params.rid;
		this.t = props.route.params?.t;
		this.encrypted = props.route.params?.encrypted;
	}

	shouldComponentUpdate(nextProps: ISearchMessagesViewProps, nextState: ISearchMessagesViewState) {
		const { loading, searchText, messages } = this.state;
		const { theme } = this.props;
		if (nextProps.theme !== theme) {
			return true;
		}
		if (nextState.loading !== loading) {
			return true;
		}
		if (nextState.searchText !== searchText) {
			return true;
		}
		if (!dequal(nextState.messages, messages)) {
			return true;
		}
		return false;
	}

	componentWillUnmount() {
		this.searchDebounced?.stop?.();
	}

	// Handle encrypted rooms search messages
	searchMessages = async (searchText: string, isStale: () => boolean): Promise<(IMessageFromServer | TMessageModel)[]> => {
		if (!searchText) {
			return [];
		}
		// If it's a encrypted, room we'll search only on the local stored messages
		if (this.encrypted) {
			const db = database.active;
			const messagesCollection = db.get('messages');
			const likeString = sanitizeLikeString(searchText);
			return messagesCollection
				.query(
					// Messages of this room
					Q.where('rid', this.rid),
					// Message content is like the search text
					Q.where('msg', Q.like(`%${likeString}%`))
				)
				.fetch();
		}
		// If it's not a encrypted room, search messages on the server
		const result = await searchMessages(this.rid, searchText, QUERY_SIZE, this.offset);
		if (result.success) {
			const urlRenderMessages = result.messages?.map(message => {
				if (message.urls && message.urls.length > 0) {
					message.urls = message.urls?.map((url, index) => {
						if (url.meta) {
							return {
								_id: index,
								title: url.meta.pageTitle,
								description: url.meta.ogDescription,
								image: url.meta.ogImage,
								url: url.url
							} as IUrl;
						}
						return {} as IUrl;
					});
				}
				return message;
			});
			if (!isStale()) {
				this.offset += QUERY_SIZE;
			}
			return urlRenderMessages;
		}
		return [];
	};
	getMessages = async (searchText: string, debounced?: boolean) => {
		const currentSearchId = this.searchId;
		const isStale = () => currentSearchId !== this.searchId;

		try {
			const messages = await this.searchMessages(searchText, isStale);
			if (isStale()) return;
			this.setState(prevState => ({
				messages: debounced ? messages : [...prevState.messages, ...messages],
				loading: false
			}));
		} catch (e) {
			if (!isStale()) this.setState({ loading: false });
			log(e);
		}
	};

	search = (searchText: string) => {
		this.searchId += 1;
		this.offset = 0;
		this.setState({ searchText, loading: true, messages: [] });
		this.searchDebounced(searchText);
	};

	searchDebounced = debounce(async (searchText: string) => {
		await this.getMessages(searchText, true);
	}, textInputDebounceTime);

	showAttachment = (attachment: IAttachment) => {
		const { navigation } = this.props;
		navigation.navigate('AttachmentView', { attachment });
	};

	navToRoomInfo = (navParam: IRoomInfoParam) => {
		const { navigation, user } = this.props;
		if (navParam.rid === user.id) {
			return;
		}
		navigation.navigate('RoomInfoView', navParam);
	};

	messageHandlers = { navToRoomInfo: this.navToRoomInfo, showAttachment: this.showAttachment };

	jumpToMessage = async ({ item }: { item: IMessageFromServer | TMessageModel }) => {
		const { isMasterDetail } = this.props;
		let params: {
			rid: string;
			jumpToMessageId: string;
			t: SubscriptionType;
			tmid?: string;
			name?: string;
		} = {
			rid: this.rid,
			jumpToMessageId: item._id,
			t: this.t
		};
		if ('tmid' in item && item.tmid) {
			Navigation.popToRoom(isMasterDetail);
			params = {
				...params,
				tmid: item.tmid,
				name: await getThreadName(this.rid, item.tmid as string, item._id),
				t: SubscriptionType.THREAD
			};
			Navigation.push('RoomView', params);
		} else {
			Navigation.popToRoom(isMasterDetail);
			Navigation.setParams(params);
		}
	};

	jumpToMessageByUrl = (messageUrl: string) => {
		try {
			const messageId = parse(messageUrl, true).query.msg;
			if (!messageId) {
				return;
			}
			const { isMasterDetail } = this.props;
			Navigation.popToRoom(isMasterDetail);
			Navigation.setParams({
				rid: this.rid,
				jumpToMessageId: messageId,
				t: this.t
			});
		} catch (e) {
			log(e);
		}
	};

	onEndReached = async () => {
		const { serverVersion } = this.props;
		const { searchText, messages, loading } = this.state;
		if (
			messages.length < this.offset ||
			this.encrypted ||
			loading ||
			compareServerVersion(serverVersion, 'lowerThan', '3.17.0')
		) {
			return;
		}
		this.setState({ loading: true });
		await this.getMessages(searchText);
	};

	renderEmpty = () => {
		const { theme } = this.props;
		return (
			<View style={[styles.listEmptyContainer, { backgroundColor: screenBackgroundColor(themes[theme], 'surfaceRoom') }]}>
				<Text style={[styles.noDataFound, { color: themes[theme].fontTitlesLabels }]}>{I18n.t('No_results_found')}</Text>
			</View>
		);
	};

	renderItem = ({ item }: { item: IMessageFromServer | TMessageModel }) => {
		const message = item as TMessageModel;
		return <Message item={message} onPress={() => this.jumpToMessage({ item })} />;
	};

	renderList = () => {
		const { messages, loading, searchText } = this.state;
		const { theme, insets } = this.props;

		if (!loading && messages.length === 0 && searchText.length) {
			return this.renderEmpty();
		}

		return (
			<A11yGateProvider>
				<MessageRoomProvider
					handlers={this.messageHandlers}
					jumpToMessage={this.jumpToMessageByUrl}
					rid={this.rid}
					isThreadRoom
					timeFormat={'MMM Do YYYY, h:mm:ss a'}>
					<FlatList
						data={messages}
						renderItem={this.renderItem}
						style={[styles.list, { backgroundColor: screenBackgroundColor(themes[theme], 'surfaceRoom') }]}
						contentContainerStyle={{ paddingBottom: insets.bottom }}
						keyExtractor={item => item._id}
						onEndReached={this.onEndReached}
						ListFooterComponent={loading ? <ActivityIndicator /> : undefined}
						onEndReachedThreshold={0.5}
						removeClippedSubviews={isIOS}
						{...scrollPersistTaps}
					/>
				</MessageRoomProvider>
			</A11yGateProvider>
		);
	};

	render() {
		const { theme } = this.props;
		return (
			<SafeAreaView
				style={{ backgroundColor: screenBackgroundColor(themes[theme], 'surfaceRoom') }}
				testID='search-messages-view'>
				<NativeHeaderSpacer />
				<View style={styles.searchContainer}>
					<FormTextInput
						autoFocus
						label={I18n.t('Search')}
						onChangeText={this.search}
						placeholder={I18n.t('Search_Messages')}
						testID='search-message-view-input'
					/>
					<Markdown msg={I18n.t('You_can_search_using_RegExp_eg')} />
					<View style={[styles.divider, { backgroundColor: themes[theme].strokeLight }]} />
				</View>
				{this.renderList()}
			</SafeAreaView>
		);
	}
}

const mapStateToProps = (state: any) => ({
	serverVersion: state.server.version,
	user: getUserSelector(state)
});

export default connect(mapStateToProps)(withTheme(withMasterDetail(withSafeAreaInsets(SearchMessagesView))));
