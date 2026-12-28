import { Component, createRef, type RefObject } from 'react';
import { type NativeStackNavigationOptions, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { type RouteProp } from '@react-navigation/native';
import { Keyboard, Text, View } from 'react-native';
import { connect } from 'react-redux';
import { Q } from '@nozbe/watermelondb';
import { type Dispatch } from 'redux';

import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { getFilenameFromUri } from '~/lib/methods/helpers/getFilenameFromUri';
import { getRoomTitle } from '~/lib/methods/helpers/getRoomTitle';
import { hasPermission } from '~/lib/methods/helpers/hasPermission';
import { type IMessageComposerRef } from '~/containers/MessageComposer/interfaces';
import { ComposerProvider } from '~/containers/MessageComposer/ComposerStore';
import { MessageComposerContainer } from '~/containers/MessageComposer/MessageComposerContainer';
import { type InsideStackParamList } from '~/stacks/types';
import { themes } from '~/lib/constants/colors';
import I18n from '~/i18n';
import { prepareQuoteMessage } from '~/containers/MessageComposer/helpers/prepareQuoteMessage';
import { sendLoadingEvent } from '~/containers/Loading';
import { headerLeftCloseModal, headerRightActions } from '~/lib/methods/helpers/navigation/headerActions';
import { type TSupportedThemes, withTheme } from '~/theme';
import { FormTextInput } from '~/containers/TextInput/FormTextInput';
import SafeAreaView from '~/containers/SafeAreaView';
import { getUserSelector } from '~/selectors/login';
import database from '~/lib/database';
import Thumbs from '~/containers/Thumbs';
import { showActionSheetRef } from '~/containers/ActionSheet/Provider';
import { AttachmentActionSheet } from '~/containers/MessageComposer/components/Attachments/AttachmentActionSheet';
import Preview from './Preview';
import Header from './Header';
import styles from './styles';
import { type IApplicationState } from '~/definitions/redux';
import { type IServer } from '~/definitions/IServer';
import { type IShareAttachment } from '~/definitions/IAttachment';
import { type IUser } from '~/definitions/IUser';
import { RootEnum } from '~/definitions/redux/TRootEnum';
import { type TThreadModel } from '~/definitions/IThread';
import { type TRoomOrPreview } from '~/definitions/TRoom';
import { sendAttachments } from '~/lib/methods/sendFileMessage/sendAttachments';
import { sendMessage } from '~/lib/methods/sendMessage';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { canUploadFile } from '~/lib/methods/helpers/media';
import { isReadOnly } from '~/lib/methods/helpers/isReadOnly';
import { isBlocked } from '~/lib/methods/helpers/room';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import { Encryption } from '~/lib/encryption';
import {
	createMessageActionStore,
	MessageActionProvider,
	type TMessageActionStore
} from '~/containers/message/stores/MessageActionStore';
import { appStart } from '~/actions/app';
import NativeHeaderSpacer from '~/containers/NativeHeaderSpacer';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';

interface IShareViewState {
	selected: IShareAttachment;
	loading: boolean;
	readOnly: boolean;
	attachments: IShareAttachment[];
	text: string;
	room: TRoomOrPreview;
	thread: TThreadModel | string;
	maxFileSize?: number;
	mediaAllowList?: string;
}

interface IShareViewProps {
	navigation: NativeStackNavigationProp<InsideStackParamList, 'ShareView'>;
	route: RouteProp<InsideStackParamList, 'ShareView'>;
	theme: TSupportedThemes;
	user: IUser;
	server: string;
	serverVersion?: string;
	FileUpload_MediaTypeWhiteList?: string;
	FileUpload_MaxFileSize?: number;
	dispatch: Dispatch;
}

type TShareServerInfo = Partial<Pick<IServer, 'version' | 'FileUpload_MaxFileSize' | 'FileUpload_MediaTypeWhiteList'>>;

class ShareView extends Component<IShareViewProps, IShareViewState> {
	private messageComposerRef: RefObject<IMessageComposerRef | null>;
	private files: any[];
	private isShareExtension: boolean;
	private serverInfo: TShareServerInfo;
	private finishShareView: (text?: string, selectedMessages?: string[]) => void;
	private sentMessage: boolean;
	private messageActionStore: TMessageActionStore;

	constructor(props: IShareViewProps) {
		super(props);
		this.messageComposerRef = createRef();
		this.files = props.route.params?.attachments ?? [];
		this.isShareExtension = props.route.params?.isShareExtension;
		this.serverInfo = props.route.params?.serverInfo ?? {};
		this.finishShareView = props.route.params?.finishShareView;
		this.sentMessage = false;
		// ShareView only ever uses the quote flow; real ids arrive later via startShareView -> setQuoteMessageIds.
		this.messageActionStore = createMessageActionStore();

		this.state = {
			selected: {} as IShareAttachment,
			loading: false,
			readOnly: false,
			attachments: [],
			text: props.route.params?.text ?? '',
			room: props.route.params?.room ?? { rid: '', t: '' },
			thread: props.route.params?.thread ?? {},
			maxFileSize: this.isShareExtension ? this.serverInfo?.FileUpload_MaxFileSize : props.FileUpload_MaxFileSize,
			mediaAllowList: this.isShareExtension ? this.serverInfo?.FileUpload_MediaTypeWhiteList : props.FileUpload_MediaTypeWhiteList
		};
		this.getServerInfo();
	}

	componentDidMount = async () => {
		const readOnly = await this.getReadOnly();
		const { attachments, selected } = await this.getAttachments();
		this.setState({ readOnly, attachments, selected }, () => this.setHeader());
		this.startShareView();
	};

	componentWillUnmount = () => {
		console.countReset(`${this.constructor.name}.render calls`);
		if (this.finishShareView && !this.sentMessage) {
			const text = this.messageComposerRef.current?.getText();
			this.finishShareView(text, this.getSelectedMessageIds());
		}
	};

	// ShareView's message action store only ever holds the quote flow.
	getSelectedMessageIds = (): string[] => {
		const { action } = this.messageActionStore.getState();
		return action?.kind === 'quote' ? action.messageIds : [];
	};

	getThreadId = (thread: TThreadModel | string | undefined) => {
		let threadId = undefined;
		if (typeof thread === 'object') {
			threadId = thread?.id;
		} else if (typeof thread === 'string') {
			threadId = thread;
		}
		return threadId;
	};

	setHeader = () => {
		const { room, thread, readOnly, attachments } = this.state;
		const { navigation } = this.props;

		const options: NativeStackNavigationOptions = {
			headerTitle: () => <Header room={room} thread={thread} />,
			...headerRightActions(!attachments.length && !readOnly ? [{ label: I18n.t('Send'), onPress: this.send }] : [])
		};

		// if is share extension show default back button
		if (!this.isShareExtension) {
			Object.assign(options, headerLeftCloseModal(navigation, 'share-view-close'));
		}

		navigation.setOptions(options);
	};

	// fetch server info
	getServerInfo = async () => {
		const { server } = this.props;
		const serversDB = database.servers;
		const serversCollection = serversDB.get('servers');
		try {
			this.serverInfo = await serversCollection.find(server);
		} catch (error) {
			// Do nothing
		}
	};

	getPermissionMobileUpload = async () => {
		const { room } = this.state;
		const db = database.active;
		const permissionsCollection = db.get('permissions');
		const uploadFilePermissionFetch = await permissionsCollection.query(Q.where('id', Q.like('mobile-upload-file'))).fetch();
		const uploadFilePermission = uploadFilePermissionFetch[0]?.roles;
		const permissionToUpload = await hasPermission([uploadFilePermission], room.rid);
		// uploadFilePermission as undefined is considered that there isn't this permission, so all can upload file.
		return !uploadFilePermission || permissionToUpload[0];
	};

	getReadOnly = async () => {
		const { room } = this.state;
		const { user } = this.props;
		const readOnly = await isReadOnly(room, user.username);
		return readOnly;
	};

	getAttachments = async () => {
		const { mediaAllowList, maxFileSize } = this.state;
		const permissionToUploadFile = await this.getPermissionMobileUpload();

		const items = await Promise.all(
			this.files.filter(Boolean).map(async item => {
				// Check server settings
				const { success: canUpload, error } = canUploadFile({
					file: item,
					allowList: mediaAllowList,
					maxFileSize,
					permissionToUploadFile
				});
				item.canUpload = canUpload;
				item.error = error;

				// get video thumbnails
				if (isAndroid && this.files.length > 1 && item.mime?.match?.(/video/)) {
					try {
						const VideoThumbnails = require('expo-video-thumbnails');
						const { uri } = await VideoThumbnails.getThumbnailAsync(item.path);
						item.uri = uri;
					} catch {
						// Do nothing
					}
				}

				// Set a filename, if there isn't any
				if (!item.filename) {
					item.filename = getFilenameFromUri(item?.path) ?? item?.path?.split('/')?.pop();
				}
				return item;
			})
		);
		return {
			attachments: items,
			selected: items[0]
		};
	};

	startShareView = async () => {
		const startShareView = this.props.route.params?.startShareView;
		if (startShareView) {
			const { selectedMessages, text } = startShareView();
			// Synchronization needed for Fabric to work
			await new Promise(resolve => setTimeout(resolve, 100));
			this.messageComposerRef.current?.setInput(text);
			this.messageActionStore.getState().actions.setQuoteMessageIds(selectedMessages);
		}
	};

	send = async () => {
		if (this.state.loading) return;

		Keyboard.dismiss();

		const { attachments, room, text, thread } = this.state;
		const { navigation, server, user, dispatch } = this.props;
		// flush the composer caption into the selected attachment before sending
		this.saveSelectedDescription();

		// if it's share extension this should show loading
		if (this.isShareExtension) {
			this.setState({ loading: true });
			sendLoadingEvent({ visible: true });
			if (!(await Encryption.canSendToRoom(room.rid))) {
				sendLoadingEvent({ visible: false });
				this.setState({ loading: false });
				showErrorAlert(I18n.t('missing_room_e2ee_description'), I18n.t('missing_room_e2ee_title'));
				return;
			}
		} else {
			this.sentMessage = true;
			this.finishShareView('', []);
			navigation.pop();
		}

		let msg: string | undefined;
		const { action } = this.messageActionStore.getState();
		if (action?.kind === 'quote') {
			msg = await prepareQuoteMessage('', action.messageIds);
		}

		const { isAltTextSupported } = this;

		try {
			// Send attachment
			if (attachments.length) {
				// On server >= 8.4, description = alt text; caption moves to msg
				const unsaved = await sendAttachments({
					attachments,
					rid: room.rid,
					tmid: this.getThreadId(thread),
					server,
					user: { id: user.id, token: user.token },
					altTextSupported: isAltTextSupported,
					getMsg: ({ description }) => (isAltTextSupported ? description || msg : msg)
				});
				if (unsaved.length) {
					this.returnComposerContents();
				}

				// Send text message
			} else if (text.length) {
				await sendMessage(room.rid, text, this.getThreadId(thread), {
					id: user.id,
					token: user.token
				} as IUser);
			}
		} catch {
			this.returnComposerContents();
		}

		// if it's share extension this should close
		if (this.isShareExtension) {
			sendLoadingEvent({ visible: false });
			dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
		}
	};

	returnComposerContents = () => {
		if (!this.isShareExtension) {
			const text = this.messageComposerRef.current?.getText();
			this.finishShareView(text, this.getSelectedMessageIds());
		}
	};

	// Persist the composer caption into the currently selected attachment's description
	saveSelectedDescription = () => {
		const { attachments, selected } = this.state;
		const text = this.messageComposerRef.current?.getText();
		attachments.forEach(att => {
			if (att.path === selected.path) {
				att.description = text;
			}
		});
	};

	updateAttachment = (path: string, updated: Partial<IShareAttachment>) => {
		this.setState(({ attachments }) => ({
			attachments: attachments.map(att => (att.path === path ? { ...att, ...updated } : att))
		}));
	};

	openAltTextSheet = (attachment: IShareAttachment) => {
		showActionSheetRef({
			children: (
				<AttachmentActionSheet attachment={attachment} onSave={updated => this.updateAttachment(attachment.path, updated)} />
			),
			snaps: ['85%'],
			fullContainer: true
		});
	};

	selectFile = (item: IShareAttachment) => {
		const { attachments } = this.state;
		if (attachments.length > 0) {
			this.saveSelectedDescription();
			this.setState({ selected: item });
			this.messageComposerRef.current?.setInput(item.description || '');
			this.openAltTextSheet(item);
		}
	};

	removeFile = (item: IShareAttachment) => {
		const { selected, attachments } = this.state;
		let newSelected = selected;
		if (item.path === selected.path) {
			const selectedIndex = attachments.findIndex(att => att.path === selected.path);
			// Selects the next one, if available
			if (attachments[selectedIndex + 1]?.path) {
				newSelected = attachments[selectedIndex + 1];
				// If it's the last thumb, selects the previous one
			} else {
				newSelected = attachments[selectedIndex - 1] || {};
			}
			this.setState({
				attachments: attachments.filter(att => att.path !== item.path),
				selected: newSelected
			});
			this.messageComposerRef.current?.setInput(newSelected.description || '');
			return;
		}
		this.setState({ attachments: attachments.filter(att => att.path !== item.path), selected: newSelected });
		this.messageComposerRef.current?.setInput(newSelected.description || '');
	};

	onChangeText = (text: string) => {
		this.setState({ text });
	};

	private get effectiveServerVersion(): string | undefined {
		const { serverVersion } = this.props;
		// Share extension targets a specific workspace; prefer its version over the Redux-connected server
		return this.isShareExtension ? this.serverInfo.version || serverVersion : serverVersion || this.serverInfo.version;
	}

	private get isAltTextSupported(): boolean {
		return compareServerVersion(this.effectiveServerVersion, 'greaterThanOrEqualTo', '8.4.0');
	}

	onRemoveQuoteMessage = (messageId: string) => {
		this.messageActionStore.getState().actions.removeQuote(messageId);
	};

	renderContent = () => {
		const { attachments, selected, text, room, thread } = this.state;
		const { theme } = this.props;

		if (attachments.length) {
			return (
				<MessageActionProvider store={this.messageActionStore}>
					<ComposerProvider
						rid={room.rid}
						t={room.t}
						roomTitle={getRoomTitle(room)}
						tmid={this.getThreadId(thread)}
						sharing
						onSendMessage={this.send}
						onRemoveQuoteMessage={this.onRemoveQuoteMessage}>
						<View style={styles.container}>
							<Preview
								// using key just to reset zoom/move after change selected
								key={selected?.path}
								item={selected}
								length={attachments.length}
								theme={theme}
							/>
							<MessageComposerContainer ref={this.messageComposerRef}>
								<Thumbs attachments={attachments} onPress={this.selectFile} onRemove={this.removeFile} />
							</MessageComposerContainer>
						</View>
					</ComposerProvider>
				</MessageActionProvider>
			);
		}

		return (
			<FormTextInput
				containerStyle={styles.inputContainer}
				inputStyle={[styles.input, styles.textInput, { backgroundColor: themes[theme].surfaceLight }]}
				placeholder=''
				onChangeText={this.onChangeText}
				defaultValue=''
				multiline
				autoFocus
				value={text}
			/>
		);
	};

	render() {
		console.count(`${this.constructor.name}.render calls`);
		const { readOnly, room } = this.state;
		const { theme } = this.props;
		if (readOnly || isBlocked(room)) {
			return (
				<View
					style={[styles.container, styles.centered, { backgroundColor: screenBackgroundColor(themes[theme], 'surfaceHover') }]}
					testID='share-view'>
					<Text style={[styles.title, { color: themes[theme].fontTitlesLabels }]}>
						{isBlocked(room) ? I18n.t('This_room_is_blocked') : I18n.t('This_room_is_read_only')}
					</Text>
				</View>
			);
		}
		return (
			<SafeAreaView style={{ backgroundColor: screenBackgroundColor(themes[theme], 'surfaceRoom') }} testID='share-view'>
				<NativeHeaderSpacer />
				{this.renderContent()}
			</SafeAreaView>
		);
	}
}

const mapStateToProps = (state: IApplicationState) => ({
	user: getUserSelector(state),
	server: state.server.server,
	serverVersion: state.server.version,
	FileUpload_MediaTypeWhiteList: state.settings.FileUpload_MediaTypeWhiteList as string,
	FileUpload_MaxFileSize: state.settings.FileUpload_MaxFileSize as number
});

export { ShareView };
export default connect(mapStateToProps)(withTheme(ShareView));
