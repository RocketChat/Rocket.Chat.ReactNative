import { Component } from 'react';
import { FlatList, Text, View } from 'react-native';
import { connect } from 'react-redux';
import { dequal } from 'dequal';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { type CompositeNavigationProp, type RouteProp } from '@react-navigation/core';
import { type EdgeInsets, withSafeAreaInsets } from 'react-native-safe-area-context';

import { type MasterDetailInsideStackParamList } from '~/stacks/MasterDetailStack/types';
import Message from '~/containers/message';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { A11yGateProvider } from '~/containers/message/stores/A11yGate';
import ActivityIndicator from '~/containers/ActivityIndicator';
import I18n from '~/i18n';
import getFileUrlAndTypeFromMessage from './getFileUrlAndTypeFromMessage';
import { themes } from '~/lib/constants/colors';
import { type TSupportedThemes, withTheme } from '~/theme';
import { getUserSelector } from '~/selectors/login';
import { withActionSheet } from '~/containers/ActionSheet/Provider';
import SafeAreaView from '~/containers/SafeAreaView';
import getThreadName from '~/lib/methods/getThreadName';
import styles from './styles';
import { type ChatsStackParamList } from '~/stacks/types';
import { type IApplicationState } from '~/definitions/redux';
import { type IRoomInfoParam } from '~/definitions/IRoom';
import { type TMessageModel, type IMessage, type TAnyMessageModel } from '~/definitions/IMessage';
import { SubscriptionType } from '~/definitions/ISubscription';
import { type IAttachment } from '~/definitions/IAttachment';
import { type IUrl } from '~/definitions/IUrl';
import { getFiles, getMessages, getPinnedMessages, togglePinMessage, toggleStarMessage } from '~/lib/services/restApi';
import { type TNavigation } from '~/stacks/stackType';
import AudioManager from '~/lib/methods/AudioManager';
import { Encryption } from '~/lib/encryption';
import Navigation from '~/lib/navigation/appNavigation';
import { withMasterDetail } from '~/lib/hooks/useMasterDetail';

interface IMessagesViewProps {
	user: {
		id: string;
		username: string;
		token: string;
	};
	navigation: CompositeNavigationProp<
		NativeStackNavigationProp<ChatsStackParamList, 'MessagesView'>,
		NativeStackNavigationProp<MasterDetailInsideStackParamList & TNavigation>
	>;
	route: RouteProp<ChatsStackParamList, 'MessagesView'>;
	theme: TSupportedThemes;
	showActionSheet: (params: { options: string[]; hasCancel: boolean }) => void;
	isMasterDetail: boolean;
	insets: EdgeInsets;
}

interface IMessagesViewState {
	loading: boolean;
	messages: IMessage[];
	message?: IMessage;
	fileLoading: boolean;
	total: number;
}

interface IParams {
	rid: string;
	t: SubscriptionType;
	tmid?: string;
	message?: TMessageModel;
	name?: string;
	fname?: string;
	prid?: string;
	jumpToMessageId?: string;
	jumpToThreadId?: string;
	roomUserId?: string;
}

class MessagesView extends Component<IMessagesViewProps, IMessagesViewState> {
	private rid: string;
	private t: SubscriptionType;
	private content: any;

	constructor(props: IMessagesViewProps) {
		super(props);
		this.state = {
			loading: false,
			messages: [],
			fileLoading: true,
			total: -1
		};
		this.setHeader();
		this.rid = props.route.params?.rid;
		this.t = props.route.params?.t;
		this.content = this.defineMessagesViewContent(props.route.params?.name);
	}

	componentDidMount() {
		this.load();
	}

	componentWillUnmount(): void {
		AudioManager.pauseAudio();
	}

	shouldComponentUpdate(nextProps: IMessagesViewProps, nextState: IMessagesViewState) {
		const { loading, messages, fileLoading } = this.state;
		const { theme } = this.props;
		if (nextProps.theme !== theme) {
			return true;
		}
		if (nextState.loading !== loading) {
			return true;
		}
		if (!dequal(nextState.messages, messages)) {
			return true;
		}
		if (fileLoading !== nextState.fileLoading) {
			return true;
		}
		return false;
	}

	setHeader = () => {
		const { route, navigation } = this.props;
		navigation.setOptions({
			title: I18n.t(route.params?.name)
		});
	};

	navToRoomInfo = (navParam: IRoomInfoParam) => {
		const { navigation } = this.props;
		navigation.navigate('RoomInfoView', navParam);
	};

	jumpToMessage = async ({ item }: { item: IMessage }) => {
		const { isMasterDetail } = this.props;
		let params: IParams = {
			rid: this.rid,
			jumpToMessageId: item._id,
			t: this.t
		};
		if (item.tmid) {
			Navigation.popToRoom(isMasterDetail);
			params = {
				...params,
				tmid: item.tmid,
				name: await getThreadName(this.rid, item.tmid, item._id),
				t: SubscriptionType.THREAD
			};
			Navigation.push('RoomView', params);
		} else {
			Navigation.popToRoom(isMasterDetail);
			Navigation.setParams(params);
		}
	};

	defineMessagesViewContent = (name: string) => {
		const { user } = this.props;
		const renderItemCommonProps = (item: TAnyMessageModel) => ({
			item,
			onPress: () => this.jumpToMessage({ item })
		});

		return {
			// Files Messages Screen
			Files: {
				name: I18n.t('Files'),
				fetchFunc: async () => {
					const { messages } = this.state;
					const result = await getFiles(this.rid, this.t, messages.length);
					if (result.success) {
						return { ...result, messages: await Encryption.decryptFiles(result.files) };
					}
				},
				noDataMsg: I18n.t('No_files'),
				testID: 'room-files-view',
				renderItem: (item: any) => (
					<Message
						{...renderItemCommonProps(item)}
						item={{
							...item,
							u: item.user,
							ts: item.ts || item.uploadedAt,
							attachments: [
								{
									title: item.name,
									description: item.description,
									...item,
									...getFileUrlAndTypeFromMessage(item)
								}
							]
						}}
					/>
				)
			},
			// Mentions Messages Screen
			Mentions: {
				name: I18n.t('Mentions'),
				fetchFunc: async () => {
					const { messages } = this.state;
					const result = await getMessages({ roomId: this.rid, type: this.t, offset: messages.length, mentionIds: [user.id] });
					if (result.success) {
						return { ...result, messages: await Encryption.decryptMessages(result.messages) };
					}
					return result;
				},
				noDataMsg: I18n.t('No_mentioned_messages'),
				testID: 'mentioned-messages-view',
				renderItem: (item: TAnyMessageModel) => <Message {...renderItemCommonProps(item)} />
			},
			// Starred Messages Screen
			Starred: {
				name: I18n.t('Starred'),
				fetchFunc: async () => {
					const { messages } = this.state;
					const result = await getMessages({ roomId: this.rid, type: this.t, offset: messages.length, starredIds: [user.id] });
					if (result.success) {
						return { ...result, messages: await Encryption.decryptMessages(result.messages) };
					}
					return result;
				},
				noDataMsg: I18n.t('No_starred_messages'),
				testID: 'starred-messages-view',
				renderItem: (item: TAnyMessageModel) => (
					<Message {...renderItemCommonProps(item)} onLongPress={() => this.onLongPress(item)} />
				),
				action: (message: IMessage) => ({
					title: I18n.t('Unstar'),
					icon: message.starred ? 'star-filled' : 'star',
					onPress: this.handleActionPress
				}),
				handleActionPress: (message: IMessage) => toggleStarMessage(message._id, message.starred)
			},
			// Pinned Messages Screen
			Pinned: {
				name: I18n.t('Pinned'),
				fetchFunc: async () => {
					const { messages } = this.state;
					const result = await getPinnedMessages({ roomId: this.rid, offset: messages.length, count: 50 });
					if (result.success) {
						return { ...result, messages: await Encryption.decryptMessages(result.messages) };
					}
					return result;
				},
				noDataMsg: I18n.t('No_pinned_messages'),
				testID: 'pinned-messages-view',
				renderItem: (item: TAnyMessageModel) => (
					<Message {...renderItemCommonProps(item)} onLongPress={() => this.onLongPress(item)} />
				),
				action: () => ({ title: I18n.t('Unpin'), icon: 'pin', onPress: this.handleActionPress }),
				handleActionPress: (message: IMessage) => togglePinMessage(message._id, message.pinned)
			}
		}[name];
	};

	load = async () => {
		const { messages, total, loading } = this.state;
		if (messages.length === total || loading) {
			return;
		}

		this.setState({ loading: true });

		try {
			const result = await this.content.fetchFunc();
			if (result.success) {
				const urlRenderMessages = result.messages?.map((message: any) => {
					if (message.urls && message.urls.length > 0) {
						message.urls = message.urls?.map((url: any, index: any) => {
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
					return { ...message };
				});
				this.setState({
					messages: [...messages, ...urlRenderMessages],
					total: result.total,
					loading: false
				});
			}
		} catch (error) {
			this.setState({ loading: false });
			console.error(error);
		}
	};

	showAttachment = (attachment: IAttachment) => {
		const { navigation } = this.props;
		navigation.navigate('AttachmentView', { attachment });
	};

	messageHandlers = { navToRoomInfo: this.navToRoomInfo, showAttachment: this.showAttachment };

	onLongPress = (message: IMessage) => {
		this.setState({ message }, this.showActionSheet);
	};

	showActionSheet = () => {
		const { message } = this.state;
		const { showActionSheet } = this.props;
		showActionSheet({ options: [this.content.action(message)], hasCancel: true });
	};

	handleActionPress = async () => {
		const { message } = this.state;

		try {
			const result = await this.content.handleActionPress(message);
			if (result.success) {
				this.setState((prevState: IMessagesViewState) => ({
					messages: prevState.messages.filter((item: IMessage) => item._id !== message?._id),
					total: prevState.total - 1
				}));
			}
		} catch {
			// Do nothing
		}
	};

	setFileLoading = (fileLoading: boolean) => {
		this.setState({ fileLoading });
	};

	renderEmpty = () => {
		const { theme } = this.props;
		return (
			<View style={[styles.listEmptyContainer, { backgroundColor: themes[theme].surfaceRoom }]} testID={this.content.testID}>
				<Text style={[styles.noDataFound, { color: themes[theme].fontTitlesLabels }]}>{this.content.noDataMsg}</Text>
			</View>
		);
	};

	renderItem = ({ item }: { item: IMessage }) => this.content.renderItem(item);

	render() {
		const { messages, loading } = this.state;
		const { theme, insets } = this.props;

		if (!loading && messages.length === 0) {
			return this.renderEmpty();
		}

		return (
			<SafeAreaView style={{ backgroundColor: themes[theme].surfaceRoom }} testID={this.content.testID}>
				<A11yGateProvider>
					<MessageRoomProvider handlers={this.messageHandlers} rid={this.rid} isThreadRoom timeFormat={'MMM Do YYYY, h:mm:ss a'}>
						<FlatList
							data={messages}
							renderItem={this.renderItem}
							style={[styles.list, { backgroundColor: themes[theme].surfaceRoom }]}
							keyExtractor={item => item._id}
							onEndReached={this.load}
							contentContainerStyle={{ paddingBottom: insets.bottom }}
							ListFooterComponent={loading ? <ActivityIndicator /> : undefined}
						/>
					</MessageRoomProvider>
				</A11yGateProvider>
			</SafeAreaView>
		);
	}
}

const mapStateToProps = (state: IApplicationState) => ({
	user: getUserSelector(state)
});

export default connect(mapStateToProps)(withTheme(withActionSheet(withMasterDetail(withSafeAreaInsets(MessagesView)))));
