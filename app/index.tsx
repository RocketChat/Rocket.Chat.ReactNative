import { Component, type ReactNode } from 'react';
import { Linking, type EmitterSubscription } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';
import { Provider } from 'react-redux';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import ResponsiveLayoutProvider from './lib/hooks/useResponsiveLayout/useResponsiveLayout';
import AppContainer from './AppContainer';
import { appInit, appInitLocalSettings } from './actions/app';
import { deepLinkingOpen } from './actions/deepLinking';
import { ActionSheetProvider } from './containers/ActionSheet/Provider';
import ConferenceCall from './containers/ConferenceCall';
import InAppNotification from './containers/InAppNotification';
import Loading from './containers/Loading';
import StatusBar from './containers/StatusBar';
import ThemeContextProvider from './containers/ThemeContextProvider';
import Toast from './containers/Toast';
import TwoFactor from './containers/TwoFactor';
import { themes } from './lib/constants/colors';
import { getAllowAnalyticsEvents, getAllowCrashReport } from './lib/methods/crashReport';
import { hasNativeHeaderBar } from './lib/methods/helpers/deviceInfo';
import log, { toggleAnalyticsEventsReport, toggleCrashErrorsReport } from './lib/methods/helpers/log';
import { preloadHeaderIcons } from './lib/methods/helpers/navigation/headerIcon';
import parseDeepLinking from './lib/methods/helpers/parseDeepLinking';
import { useAppTheme } from './lib/methods/helpers/theme';
import { initializePushNotifications, onNotification } from './lib/notifications';
import { getInitialNotification, setupVideoConfActionListener } from './lib/notifications/videoConf/getInitialNotification';
import {
	getInitialMediaCallEvents,
	setupMediaCallEvents,
	type MediaCallEventsAdapters
} from './lib/services/voip/MediaCallEvents';
import store from './lib/store';
import { initStore } from './lib/store/auxStore';
import ChangePasscodeView from './views/ChangePasscodeView';
import ScreenLockedView from './views/ScreenLockedView';

enableScreens();
initStore(store);

const AppProviders = ({ children }: { children: ReactNode }) => {
	const { theme, themePreferences } = useAppTheme();
	return (
		<SafeAreaProvider style={{ backgroundColor: themes[theme].surfaceRoom }}>
			<Provider store={store}>
				<ThemeContextProvider theme={theme} themePreferences={themePreferences}>
					{children}
				</ThemeContextProvider>
			</Provider>
		</SafeAreaProvider>
	);
};

export default class Root extends Component {
	private deepLinkSubscription?: EmitterSubscription;
	private videoConfActionCleanup?: () => void;
	private mediaCallEventCleanup?: () => void;

	constructor(props: any) {
		super(props);
		this.init();
		this.initCrashReport();
	}

	private getMediaCallEventsAdapters(): MediaCallEventsAdapters {
		return {
			getActiveServerUrl: () => store.getState().server.server,
			onOpenDeepLink: params => store.dispatch(deepLinkingOpen(params))
		};
	}

	componentDidMount() {
		this.deepLinkSubscription = Linking.addEventListener('url', ({ url }) => {
			const parsedDeepLinkingURL = parseDeepLinking(url);
			if (parsedDeepLinkingURL) {
				store.dispatch(deepLinkingOpen(parsedDeepLinkingURL));
			}
		});

		// Set up video conf action listener for background accept/decline
		this.videoConfActionCleanup = setupVideoConfActionListener();
		// Set up media call event listeners for incoming calls
		this.mediaCallEventCleanup = setupMediaCallEvents(this.getMediaCallEventsAdapters());
	}

	componentWillUnmount() {
		this.deepLinkSubscription?.remove();
		this.videoConfActionCleanup?.();
		this.mediaCallEventCleanup?.();
	}

	init = async () => {
		store.dispatch(appInitLocalSettings());

		const [, initialNotification] = await Promise.all([
			hasNativeHeaderBar ? preloadHeaderIcons().catch(log) : undefined,
			initializePushNotifications()
		]);

		if (initialNotification) {
			if ('configured' in initialNotification) {
				return;
			}
			onNotification(initialNotification);
			return;
		}

		const handledVideoConf = await getInitialNotification();
		if (handledVideoConf) {
			return;
		}

		const voipInitialHandled = await getInitialMediaCallEvents(this.getMediaCallEventsAdapters());
		if (voipInitialHandled) {
			// VoIP path already dispatched navigation (or will via deep linking); do not call appInit() in parallel
			return;
		}

		// Open app from deep linking
		const deepLinking = await Linking.getInitialURL();
		const parsedDeepLinkingURL = parseDeepLinking(deepLinking!);
		if (parsedDeepLinkingURL) {
			store.dispatch(deepLinkingOpen(parsedDeepLinkingURL));
			return;
		}

		// Open app from app icon
		store.dispatch(appInit());
	};

	initCrashReport = () => {
		getAllowCrashReport().then(allowCrashReport => {
			toggleCrashErrorsReport(allowCrashReport);
		});
		getAllowAnalyticsEvents().then(allowAnalyticsEvents => {
			toggleAnalyticsEventsReport(allowAnalyticsEvents);
		});
	};

	render() {
		return (
			<AppProviders>
				<ResponsiveLayoutProvider>
					<GestureHandlerRootView>
						<KeyboardProvider>
							<ActionSheetProvider>
								<StatusBar />
								<AppContainer />
								<TwoFactor />
								<ScreenLockedView />
								<ChangePasscodeView />
								<InAppNotification />
								<ConferenceCall />
								<Toast />
								<Loading />
							</ActionSheetProvider>
						</KeyboardProvider>
					</GestureHandlerRootView>
				</ResponsiveLayoutProvider>
			</AppProviders>
		);
	}
}
