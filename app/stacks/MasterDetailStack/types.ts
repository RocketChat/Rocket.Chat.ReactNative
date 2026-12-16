import { type NavigatorScreenParams } from '@react-navigation/core';

import { type IAttachment } from '~/definitions/IAttachment';
import { type ILivechatDepartment } from '~/definitions/ILivechatDepartment';
import { type ILivechatTag } from '~/definitions/ILivechatTag';
import { type IMessage, type TAnyMessageModel } from '~/definitions/IMessage';
import { type ISubscription, type SubscriptionType, type TSubscriptionModel } from '~/definitions/ISubscription';
import { type TChangeAvatarViewContext } from '~/definitions/TChangeAvatarViewContext';
import { type CategoryViewParams } from '~/views/CategoryView';
import { type CategorySettingsViewParams } from '~/views/CategorySettingsView';
import { type ConfirmCategoryRoomsViewParams } from '~/views/CategorySettingsView/ConfirmCategoryRoomsView';
import { type ManageCategoryRoomsViewParams } from '~/views/CategorySettingsView/ManageCategoryRoomsView';
import { type RenameCategoryViewParams } from '~/views/CategorySettingsView/RenameCategoryView';
import { type CreateCategoryViewParams } from '~/views/CreateCategoryView';
import { type NewMessageViewParams } from '~/views/NewMessageView';
import { type CategoryRoomsViewParams } from '~/views/CreateCategoryView/CategoryRoomsView';
import { type ConfirmCategoryViewParams } from '~/views/CreateCategoryView/ConfirmCategoryView';
import { type JitsiMeetViewParams, type VideoConfWebViewParams } from '~/stacks/types';

export type MasterDetailChatsStackParamList = {
	RoomView: {
		rid: string;
		t: SubscriptionType;
		tmid?: string;
		message?: string;
		name?: string;
		fname?: string;
		prid?: string;
		room: ISubscription;
		jumpToMessageId?: string;
		jumpToThreadId?: string;
		roomUserId?: string;
	};
};

export type MasterDetailSplitParamList = {
	RoomsListStackNavigator: NavigatorScreenParams<{ RoomsListView: undefined; CategoryView: CategoryViewParams }>;
	ChatsStackNavigator: NavigatorScreenParams<MasterDetailChatsStackParamList>;
};

export type ModalStackParamList = {
	RoomActionsView: {
		room: ISubscription;
		member?: any;
		rid: string;
		t: SubscriptionType;
		joined: boolean;
		omnichannelPermissions?: {
			canForwardGuest: boolean;
			canReturnQueue: boolean;
			canViewCannedResponse: boolean;
			canPlaceLivechatOnHold: boolean;
		};
	};
	RoomInfoView: {
		room?: ISubscription;
		member?: any;
		rid: string;
		t: SubscriptionType;
		showCloseModal?: boolean;
		fromRid?: string;
		itsMe?: boolean;
	};
	SelectListView: {
		data: any;
		title: string;
		infoText: string;
		nextAction: Function;
		showAlert?: () => void | boolean;
		isSearch?: boolean;
		onSearch?: Function;
		isRadio?: boolean;
	};
	ChangeAvatarView: {
		context: TChangeAvatarViewContext;
		titleHeader?: string;
		room?: ISubscription;
		t?: SubscriptionType;
	};
	RoomInfoEditView: {
		rid: string;
	};
	RoomMembersView: {
		rid: string;
		room: TSubscriptionModel;
		joined?: boolean;
	};
	DiscussionsView: {
		rid: string;
		t: SubscriptionType;
	};
	SearchMessagesView: {
		rid: string;
		t: SubscriptionType;
		encrypted?: boolean;
		showCloseModal?: boolean;
	};
	SelectedUsersView: {
		maxUsers?: number;
		showButton?: boolean;
		title?: string;
		buttonText?: string;
		showSkipText?: boolean;
		nextAction?: Function;
	};
	InviteUsersView: {
		rid: string;
	};
	AddChannelTeamView: {
		teamId?: string;
		teamChannels: []; // TODO: Change
	};
	AddExistingChannelView: {
		teamId?: boolean;
	};
	InviteUsersEditView: {
		rid: string;
	};
	MessagesView: {
		rid: string;
		t: SubscriptionType;
		name: string;
	};
	AutoTranslateView: {
		rid: string;
		room: ISubscription;
	};
	DirectoryView: undefined;
	QueueListView: undefined;
	NotificationPrefView: {
		rid: string;
		room: ISubscription;
	};
	E2EEToggleRoomView: {
		rid: string;
	};
	ForwardMessageView: {
		message: TAnyMessageModel;
	};
	ForwardLivechatView: {
		rid: string;
	};
	CloseLivechatView: {
		rid: string;
		departmentId?: string;
		departmentInfo?: ILivechatDepartment;
		tagsList?: ILivechatTag[];
	};
	CannedResponsesListView: {
		rid: string;
	};
	CannedResponseDetail: {
		cannedResponse: {
			shortcut: string;
			text: string;
			scopeName: string;
			tags: string[];
		};
		room: ISubscription;
	};
	LivechatEditView: {
		room: ISubscription;
		roomUser: any; // TODO: Change
	};
	ThreadMessagesView: {
		rid: string;
		t: SubscriptionType;
	};
	TeamChannelsView: {
		teamId: string;
		joined: boolean;
	};
	ReadReceiptsView: {
		messageId: string;
	};
	SettingsView: undefined;
	LanguageView: undefined;
	ThemeView: undefined;
	DefaultBrowserView: undefined;
	ScreenLockConfigView: undefined;
	StatusView: undefined;
	ProfileView: undefined;
	ChangePasswordView: undefined;
	DisplayPrefsView: undefined;
	CategoryOrderView: undefined;
	CategorySettingsView: CategorySettingsViewParams;
	ManageCategoryRoomsView: ManageCategoryRoomsViewParams;
	ConfirmCategoryRoomsView: ConfirmCategoryRoomsViewParams;
	RenameCategoryView: RenameCategoryViewParams;
	AdminPanelView: undefined;
	NewMessageView: NewMessageViewParams;
	CreateCategoryView: CreateCategoryViewParams;
	CategoryRoomsView: CategoryRoomsViewParams;
	ConfirmCategoryView: ConfirmCategoryViewParams;
	CreateChannelView: {
		isTeam?: boolean; // TODO: To check
		teamId?: string;
		categoryId?: string;
	};
	CreateDiscussionView: {
		channel: ISubscription;
		message: IMessage;
		showCloseModal: boolean;
		categoryId?: string;
	};
	E2ESaveYourPasswordView: undefined;
	E2EHowItWorksView: {
		showCloseModal: boolean;
	};
	E2EEnterYourPasswordView: undefined;
	UserPreferencesView: undefined;
	UserNotificationPrefView: undefined;
	SecurityPrivacyView: undefined;
	MediaAutoDownloadView: undefined;
	E2EEncryptionSecurityView: undefined;
	PushTroubleshootView: undefined;
	LegalView: undefined;
	OpenSourceLibrariesView: undefined;
	SupportedVersionsWarning: {
		showCloseButton?: boolean;
	};
	ReportUserView: {
		username: string;
		userId: string;
		name: string;
	};
	AccessibilityAndAppearanceView: undefined;
};

export type MasterDetailInsideStackParamList = {
	DrawerNavigator: NavigatorScreenParams<Partial<MasterDetailSplitParamList>>;
	ModalStackNavigator: NavigatorScreenParams<ModalStackParamList>;
	ModalBlockView: {
		data: any; // TODO: Change
	};
	JitsiMeetView: JitsiMeetViewParams;
	VideoConfWebView: VideoConfWebViewParams;
	ConferenceView: undefined;
	ShareView: {
		attachments: IAttachment[];
		isShareView?: boolean;
		serverInfo: {};
		text: string;
		room: ISubscription;
		thread: any; // TODO: Change
	};
	CallView: undefined;
};
