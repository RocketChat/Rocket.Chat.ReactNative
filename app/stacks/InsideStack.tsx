import { useContext, type ComponentType } from 'react';
import { I18nManager } from 'react-native';
import {
	createNativeStackNavigator,
	createNativeStackScreen,
	type NativeStackNavigationOptions
} from '@react-navigation/native-stack';
import { createDrawerNavigator } from '@react-navigation/drawer';
import { getFocusedRouteNameFromRoute, type StaticScreenProps } from '@react-navigation/native';

import { ThemeContext } from '../theme';
import { defaultHeader, themedHeader } from '../lib/methods/helpers/navigation';
import { sharedTransitionScreenLayout } from '../lib/navigation/SharedTransitionScreen';
import withNavigation from '../lib/navigation/withNavigation';
import Sidebar from '../views/SidebarView';
import { isIOS } from '../lib/methods/helpers/deviceInfo';
import { DRAWER_SWIPE_EDGE_WIDTH } from '../lib/constants/gestures';
import { type TNavigation } from './stackType';
import RoomView from '../views/RoomView';
import RoomsListView from '../views/RoomsListView';
import CategoryView from '../views/CategoryView';
import CategorySettingsView from '../views/CategorySettingsView';
import ManageCategoryRoomsView from '../views/CategorySettingsView/ManageCategoryRoomsView';
import ConfirmCategoryRoomsView from '../views/CategorySettingsView/ConfirmCategoryRoomsView';
import RenameCategoryView from '../views/CategorySettingsView/RenameCategoryView';
import RoomActionsView from '../views/RoomActionsView';
import RoomInfoView from '../views/RoomInfoView';
import ReportUserView from '../views/ReportUserView';
import RoomInfoEditView from '../views/RoomInfoEditView';
import RoomMembersView from '../views/RoomMembersView';
import SearchMessagesView from '../views/SearchMessagesView';
import SelectedUsersView from '../views/SelectedUsersView';
import InviteUsersView from '../views/InviteUsersView';
import InviteUsersEditView from '../views/InviteUsersEditView';
import MessagesView from '../views/MessagesView';
import AutoTranslateView from '../views/AutoTranslateView';
import DirectoryView from '../views/DirectoryView';
import NotificationPrefView from '../views/NotificationPreferencesView';
import E2EEToggleRoomView from '../views/E2EEToggleRoomView';
import ForwardLivechatView from '../views/ForwardLivechatView';
import CloseLivechatView from '../views/CloseLivechatView';
import LivechatEditView from '../views/LivechatEditView';
import PickerView from '../views/PickerView';
import ThreadMessagesView from '../views/ThreadMessagesView';
import TeamChannelsView from '../views/TeamChannelsView';
import ReadReceiptsView from '../views/ReadReceiptView';
import CannedResponsesListView from '../views/CannedResponsesListView';
import CannedResponseDetail from '../views/CannedResponseDetail';
import ConferenceView from '../views/ConferenceView';
import JitsiMeetView from '../views/JitsiMeetView';
import VideoConfWebView from '../views/VideoConfWebView';
import DiscussionsView from '../views/DiscussionsView';
import ChangeAvatarView from '../views/ChangeAvatarView';
import AddChannelTeamView from '../views/AddChannelTeamView';
import AddExistingChannelView from '../views/AddExistingChannelView';
import SelectListView from '../views/SelectListView';
import QueueListView from '../ee/omnichannel/views/QueueListView';
import ProfileView from '../views/ProfileView';
import UserPreferencesView from '../views/UserPreferencesView';
import UserNotificationPrefView from '../views/UserNotificationPreferencesView';
import ChangePasswordView from '../views/ChangePasswordView';
import SettingsView from '../views/SettingsView';
import SecurityPrivacyView from '../views/SecurityPrivacyView';
import GetHelpView from '../views/GetHelpView';
import PushTroubleshootView from '../views/PushTroubleshootView';
import E2EEncryptionSecurityView from '../views/E2EEncryptionSecurityView';
import LanguageView from '../views/LanguageView';
import DefaultBrowserView from '../views/DefaultBrowserView';
import ScreenLockConfigView from '../views/ScreenLockConfigView';
import MediaAutoDownloadView from '../views/MediaAutoDownloadView';
import LegalView from '../views/LegalView';
import AccessibilityAndAppearanceView from '../views/AccessibilityAndAppearanceView';
import DisplayPrefsView from '../views/DisplayPrefsView';
import CategoryOrderView from '../views/CategoryOrderView';
import ThemeView from '../views/ThemeView';
import AdminPanelView from '../views/AdminPanelView';
import NewMessageView, { type NewMessageViewParams } from '../views/NewMessageView';
import CreateChannelView from '../views/CreateChannelView';
import CreateCategoryView from '../views/CreateCategoryView';
import CategoryRoomsView from '../views/CreateCategoryView/CategoryRoomsView';
import ConfirmCategoryView from '../views/CreateCategoryView/ConfirmCategoryView';
import CreateDiscussionView from '../views/CreateDiscussionView';
import ForwardMessageView from '../views/ForwardMessageView';
import E2ESaveYourPasswordView from '../views/E2ESaveYourPasswordView';
import E2EHowItWorksView from '../views/E2EHowItWorksView';
import E2EEnterYourPasswordView from '../views/E2EEnterYourPasswordView';
import AttachmentView from '../views/AttachmentView';
import MarkdownTableView from '../views/MarkdownTableView';
import ModalBlockView from '../views/ModalBlockView';
import StatusView from '../views/StatusView';
import ShareView from '../views/ShareView';
import CallView from '../views/CallView';

// Cast through `any` to break the navigation-prop type cycle; removing it reintroduces a real TS circular ref.
const RoomViewScreen = withNavigation(RoomView as any) as any;
const RoomActionsViewScreen = withNavigation(RoomActionsView as any) as any;
const SelectListViewScreen = withNavigation(SelectListView as any) as any;
const RoomInfoEditViewScreen = withNavigation(RoomInfoEditView as any) as any;
const SearchMessagesViewScreen = withNavigation(SearchMessagesView as any) as any;
const InviteUsersViewScreen = withNavigation(InviteUsersView as any) as any;
const MessagesViewScreen = withNavigation(MessagesView as any) as any;
const DirectoryViewScreen = withNavigation(DirectoryView as any) as any;
const PushTroubleshootViewScreen: ComponentType<StaticScreenProps<undefined>> = withNavigation(
	PushTroubleshootView as any
) as any;
const LivechatEditViewScreen = withNavigation(LivechatEditView as any) as any;
const ThreadMessagesViewScreen = withNavigation(ThreadMessagesView as any) as any;
const TeamChannelsViewScreen = withNavigation(TeamChannelsView as any) as any;
const ReadReceiptsViewScreen = withNavigation(ReadReceiptsView as any) as any;
const CannedResponsesListViewScreen = withNavigation(CannedResponsesListView as any) as any;
const ProfileViewScreen: ComponentType<StaticScreenProps<undefined>> = withNavigation(ProfileView as any) as any;
const ChangePasswordViewScreen: ComponentType<StaticScreenProps<undefined>> = withNavigation(ChangePasswordView as any) as any;
const UserPreferencesViewScreen: ComponentType<StaticScreenProps<undefined>> = withNavigation(UserPreferencesView as any) as any;
const SecurityPrivacyViewScreen: ComponentType<StaticScreenProps<undefined>> = withNavigation(SecurityPrivacyView as any) as any;
const ScreenLockConfigViewScreen: ComponentType<StaticScreenProps<undefined>> = withNavigation(
	ScreenLockConfigView as any
) as any;
const CreateDiscussionViewScreen = withNavigation(CreateDiscussionView as any) as any;
const E2EEnterYourPasswordViewScreen: ComponentType<StaticScreenProps<undefined>> = withNavigation(
	E2EEnterYourPasswordView as any
) as any;
const ShareViewScreen = withNavigation(ShareView as any) as any;
const ModalBlockViewScreen = withNavigation(ModalBlockView as any) as any;
const RoomInfoViewScreen = RoomInfoView as any;
const ReportUserViewScreen = ReportUserView as any;
const RoomMembersViewScreen = RoomMembersView as any;
const DiscussionsViewScreen = DiscussionsView as any;
const SelectedUsersViewScreen = SelectedUsersView as any;
const InviteUsersEditViewScreen = InviteUsersEditView as any;
const AutoTranslateViewScreen = AutoTranslateView as any;
const NotificationPrefViewScreen = NotificationPrefView as any;
const E2EEToggleRoomViewScreen = withNavigation(E2EEToggleRoomView as any) as any;
const CloseLivechatViewScreen = CloseLivechatView as any;
const CreateChannelViewScreen = CreateChannelView as any;
const AddChannelTeamViewScreen = AddChannelTeamView as any;
const AddExistingChannelViewScreen = AddExistingChannelView as any;
const CannedResponseDetailScreen = CannedResponseDetail as any;
const ConferenceViewScreen = ConferenceView as any;
const ChangeAvatarViewScreen = ChangeAvatarView as any;
const UserNotificationPrefViewScreen: ComponentType<StaticScreenProps<undefined>> = UserNotificationPrefView as any;
const SettingsViewScreen: ComponentType<StaticScreenProps<undefined>> = SettingsView as any;
const E2EEncryptionSecurityViewScreen: ComponentType<StaticScreenProps<undefined>> = E2EEncryptionSecurityView as any;
const LanguageViewScreen: ComponentType<StaticScreenProps<undefined>> = LanguageView as any;
const DefaultBrowserViewScreen: ComponentType<StaticScreenProps<undefined>> = DefaultBrowserView as any;
const MediaAutoDownloadViewScreen: ComponentType<StaticScreenProps<undefined>> = MediaAutoDownloadView as any;
const GetHelpViewScreen: ComponentType<StaticScreenProps<undefined>> = GetHelpView as any;
const LegalViewScreen: ComponentType<StaticScreenProps<undefined>> = LegalView as any;
const AccessibilityAndAppearanceViewScreen: ComponentType<StaticScreenProps<undefined>> = AccessibilityAndAppearanceView as any;
const DisplayPrefsViewScreen: ComponentType<StaticScreenProps<undefined>> = DisplayPrefsView as any;
const ThemeViewScreen: ComponentType<StaticScreenProps<undefined>> = ThemeView as any;
const AdminPanelViewScreen: ComponentType<StaticScreenProps<undefined>> = AdminPanelView as any;
const NewMessageViewScreen: ComponentType<StaticScreenProps<NewMessageViewParams>> = NewMessageView as any;
const ForwardMessageViewScreen = ForwardMessageView as any;
const E2ESaveYourPasswordViewScreen: ComponentType<StaticScreenProps<undefined>> = E2ESaveYourPasswordView as any;
const E2EHowItWorksViewScreen = E2EHowItWorksView as any;
const StatusViewScreen: ComponentType<StaticScreenProps<undefined>> = StatusView as any;
const CallViewScreen: ComponentType<StaticScreenProps<undefined>> = CallView as any;
const QueueListViewScreen: ComponentType<StaticScreenProps<undefined>> = QueueListView as any;

// Explicit param types so the TNavigation screens keep precise route params instead of inferred `any`.
const PickerViewScreen: ComponentType<StaticScreenProps<TNavigation['PickerView']>> = PickerView as any;
const ForwardLivechatViewScreen: ComponentType<StaticScreenProps<TNavigation['ForwardLivechatView']>> =
	ForwardLivechatView as any;
const AttachmentViewScreen: ComponentType<StaticScreenProps<TNavigation['AttachmentView']>> = AttachmentView as any;

const ChatsStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		RoomsListView: createNativeStackScreen({
			screen: RoomsListView,
			options: { freezeOnBlur: true }
		}),
		CategoryView: createNativeStackScreen({
			screen: CategoryView,
			options: ({ route }) => ({ title: route.params.title })
		}),
		CategorySettingsView,
		ManageCategoryRoomsView,
		ConfirmCategoryRoomsView,
		RenameCategoryView,
		RoomView: RoomViewScreen,
		RoomActionsView: createNativeStackScreen({
			screen: RoomActionsViewScreen,
			options: (args: any): NativeStackNavigationOptions => (RoomActionsView as any).navigationOptions(args)
		}),
		SelectListView: SelectListViewScreen,
		RoomInfoView: RoomInfoViewScreen,
		ReportUserView: ReportUserViewScreen,
		RoomInfoEditView: RoomInfoEditViewScreen,
		ChangeAvatarView: ChangeAvatarViewScreen,
		RoomMembersView: RoomMembersViewScreen,
		DiscussionsView: DiscussionsViewScreen,
		SearchMessagesView: createNativeStackScreen({
			screen: SearchMessagesViewScreen,
			options: (args: any): NativeStackNavigationOptions => (SearchMessagesView as any).navigationOptions(args)
		}),
		SelectedUsersView: SelectedUsersViewScreen,
		InviteUsersView: InviteUsersViewScreen,
		InviteUsersEditView: InviteUsersEditViewScreen,
		MessagesView: MessagesViewScreen,
		AutoTranslateView: AutoTranslateViewScreen,
		DirectoryView: DirectoryViewScreen,
		DisplayPrefsView: DisplayPrefsViewScreen,
		CategoryOrderView,
		NotificationPrefView: NotificationPrefViewScreen,
		E2EEToggleRoomView: E2EEToggleRoomViewScreen,
		PushTroubleshootView: PushTroubleshootViewScreen,
		ForwardLivechatView: ForwardLivechatViewScreen,
		CloseLivechatView: CloseLivechatViewScreen,
		LivechatEditView: LivechatEditViewScreen,
		PickerView: PickerViewScreen,
		ThreadMessagesView: ThreadMessagesViewScreen,
		TeamChannelsView: TeamChannelsViewScreen,
		CreateChannelView: CreateChannelViewScreen,
		AddChannelTeamView: AddChannelTeamViewScreen,
		AddExistingChannelView: AddExistingChannelViewScreen,
		ReadReceiptsView: createNativeStackScreen({
			screen: ReadReceiptsViewScreen,
			options: (args: any): NativeStackNavigationOptions => (ReadReceiptsView as any).navigationOptions(args)
		}),
		QueueListView: QueueListViewScreen,
		CannedResponsesListView: CannedResponsesListViewScreen,
		CannedResponseDetail: CannedResponseDetailScreen
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const ProfileStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		ProfileView: ProfileViewScreen,
		ChangePasswordView: ChangePasswordViewScreen,
		UserPreferencesView: UserPreferencesViewScreen,
		ChangeAvatarView: ChangeAvatarViewScreen,
		UserNotificationPrefView: UserNotificationPrefViewScreen,
		PushTroubleshootView: PushTroubleshootViewScreen,
		PickerView: PickerViewScreen
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const SettingsStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		SettingsView: SettingsViewScreen,
		SecurityPrivacyView: SecurityPrivacyViewScreen,
		PushTroubleshootView: PushTroubleshootViewScreen,
		E2EEncryptionSecurityView: E2EEncryptionSecurityViewScreen,
		LanguageView: LanguageViewScreen,
		DefaultBrowserView: DefaultBrowserViewScreen,
		MediaAutoDownloadView: MediaAutoDownloadViewScreen,
		GetHelpView: GetHelpViewScreen,
		LegalView: LegalViewScreen,
		ScreenLockConfigView: createNativeStackScreen({
			screen: ScreenLockConfigViewScreen,
			options: (): NativeStackNavigationOptions => (ScreenLockConfigView as any).navigationOptions()
		})
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const AdminPanelStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		AdminPanelView: AdminPanelViewScreen
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const AccessibilityStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		AccessibilityAndAppearanceView: AccessibilityAndAppearanceViewScreen,
		DisplayPrefsView: DisplayPrefsViewScreen,
		CategoryOrderView,
		ThemeView: ThemeViewScreen
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const DRAWER_STACK_ROOT_SCREENS = [
	'RoomsListView',
	'ProfileView',
	'SettingsView',
	'AdminPanelView',
	'AccessibilityAndAppearanceView'
];

const isNestedStackAtRoot = (route: Parameters<typeof getFocusedRouteNameFromRoute>[0]) => {
	const focusedScreen = getFocusedRouteNameFromRoute(route);
	return !focusedScreen || DRAWER_STACK_ROOT_SCREENS.includes(focusedScreen);
};

const DrawerStack = createDrawerNavigator({
	screenOptions: ({ route }) => ({
		swipeEnabled: isNestedStackAtRoot(route),
		swipeEdgeWidth: DRAWER_SWIPE_EDGE_WIDTH,
		headerShown: false,
		drawerPosition: I18nManager.isRTL ? 'right' : 'left',
		drawerType: 'slide',
		freezeOnBlur: true
	}),
	screens: {
		ChatsStackNavigator: ChatsStack,
		ProfileStackNavigator: ProfileStack,
		SettingsStackNavigator: SettingsStack,
		AdminPanelStackNavigator: AdminPanelStack,
		AccessibilityStackNavigator: AccessibilityStack
	}
}).with(({ Navigator }) => {
	const { colors } = useContext(ThemeContext);
	return (
		<Navigator
			drawerContent={({ navigation }) => <Sidebar navigation={navigation as any} />}
			screenOptions={{ overlayColor: `rgba(0,0,0,${colors.backdropOpacity})` }}
		/>
	);
});

const NewMessageStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		NewMessageView: NewMessageViewScreen,
		SelectedUsersView: SelectedUsersViewScreen,
		CreateChannelView: CreateChannelViewScreen,
		CreateDiscussionView: CreateDiscussionViewScreen,
		ForwardMessageView: ForwardMessageViewScreen,
		CreateCategoryView,
		CategoryRoomsView,
		ConfirmCategoryView
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const E2ESaveYourPasswordStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		E2ESaveYourPasswordView: E2ESaveYourPasswordViewScreen,
		E2EHowItWorksView: E2EHowItWorksViewScreen
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const E2EEnterYourPasswordStack = createNativeStackNavigator({
	screenOptions: defaultHeader,
	screens: {
		E2EEnterYourPasswordView: E2EEnterYourPasswordViewScreen,
		E2EEncryptionSecurityView: E2EEncryptionSecurityViewScreen
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

const InsideStack = createNativeStackNavigator({
	screenOptions: { ...defaultHeader, presentation: 'containedModal' },
	screenLayout: sharedTransitionScreenLayout,
	screens: {
		DrawerNavigator: createNativeStackScreen({
			screen: DrawerStack,
			options: { headerShown: false }
		}),
		NewMessageStackNavigator: createNativeStackScreen({
			screen: NewMessageStack,
			options: { headerShown: false }
		}),
		E2ESaveYourPasswordStackNavigator: createNativeStackScreen({
			screen: E2ESaveYourPasswordStack,
			options: { headerShown: false }
		}),
		E2EEnterYourPasswordStackNavigator: createNativeStackScreen({
			screen: E2EEnterYourPasswordStack,
			options: { headerShown: false }
		}),
		AttachmentView: AttachmentViewScreen,
		MarkdownTableView: createNativeStackScreen({
			screen: MarkdownTableView,
			options: { presentation: 'card' }
		}),
		StatusView: StatusViewScreen,
		ShareView: ShareViewScreen,
		ModalBlockView: createNativeStackScreen({
			screen: ModalBlockViewScreen,
			options: (args: any): NativeStackNavigationOptions => (ModalBlockView as any).navigationOptions(args)
		}),
		CallView: createNativeStackScreen({
			screen: CallViewScreen,
			options: { headerShown: false }
		}),
		JitsiMeetView: createNativeStackScreen({
			screen: JitsiMeetView,
			options: { headerShown: false, presentation: 'card', animation: isIOS ? 'default' : 'none' }
		}),
		VideoConfWebView: createNativeStackScreen({
			screen: VideoConfWebView,
			options: { animation: isIOS ? 'default' : 'none' }
		}),
		// Lives at the root, not in ChatsStack: the conference header is mounted app-wide, so
		// "return to call" has to resolve from Settings, Profile and Admin too.
		ConferenceView: createNativeStackScreen({
			screen: ConferenceViewScreen,
			options: { headerShown: false, animation: isIOS ? 'default' : 'none' }
		})
	}
}).with(({ Navigator }) => {
	const { theme } = useContext(ThemeContext);
	return <Navigator screenOptions={themedHeader(theme)} />;
});

export default InsideStack;
