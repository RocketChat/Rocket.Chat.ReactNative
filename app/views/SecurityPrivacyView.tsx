import AsyncStorage from '@react-native-async-storage/async-storage';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';

import * as List from '../containers/List';
import SafeAreaView from '../containers/SafeAreaView';
import I18n from '../i18n';
import { ANALYTICS_EVENTS_KEY, CRASH_REPORT_KEY } from '../lib/constants/keys';
import { useAppSelector } from '../lib/hooks/useAppSelector';
import useServer from '../lib/methods/useServer';
import { type SettingsStackParamList } from '../stacks/types';
import { handleLocalAuthentication, logUnlessUserCanceled } from '../lib/methods/helpers/localAuthentication';
import { pressWithToggleHaptic } from '../lib/methods/helpers/haptics';
import {
	events,
	getReportAnalyticsEventsValue,
	getReportCrashErrorsValue,
	logEvent,
	toggleAnalyticsEventsReport,
	toggleCrashErrorsReport
} from '../lib/methods/helpers/log';
import Switch from '../containers/Switch';

interface ISecurityPrivacyViewProps {
	navigation: NativeStackNavigationProp<SettingsStackParamList, 'SecurityPrivacyView'>;
}

const SecurityPrivacyView = ({ navigation }: ISecurityPrivacyViewProps) => {
	const [crashReportState, setCrashReportState] = useState(getReportCrashErrorsValue);
	const [analyticsEventsState, setAnalyticsEventsState] = useState(getReportAnalyticsEventsValue);
	const [server] = useServer();

	const e2eEnabled = useAppSelector(state => state.settings.E2E_Enable);

	useEffect(() => {
		navigation.setOptions({
			title: I18n.t('Security_and_privacy')
		});
	}, [navigation]);

	const toggleCrashReport = (value: boolean) => {
		logEvent(events.SP_TOGGLE_CRASH_REPORT);
		AsyncStorage.setItem(CRASH_REPORT_KEY, JSON.stringify(value));
		setCrashReportState(value);
		toggleCrashErrorsReport(value);
	};

	const toggleAnalyticsEvents = (value: boolean) => {
		logEvent(events.SP_TOGGLE_ANALYTICS_EVENTS);
		AsyncStorage.setItem(ANALYTICS_EVENTS_KEY, JSON.stringify(value));
		setAnalyticsEventsState(value);
		toggleAnalyticsEventsReport(value);
	};

	const navigateToScreen = (screen: 'E2EEncryptionSecurityView' | 'ScreenLockConfigView') => {
		// @ts-ignore
		logEvent(events[`SP_GO_${screen.replace('View', '').toUpperCase()}`]);
		navigation.navigate(screen);
	};

	const navigateToScreenLockConfigView = async () => {
		if (server?.autoLock) {
			try {
				await handleLocalAuthentication({ canCloseModal: true });
			} catch (e) {
				logUnlessUserCanceled(e);
				return;
			}
		}
		navigateToScreen('ScreenLockConfigView');
	};

	return (
		<SafeAreaView testID='security-privacy-view'>
			<List.Container testID='security-privacy-view-list'>
				<List.Section>
					<List.Separator />
					{e2eEnabled ? (
						<>
							<List.Item
								title='E2E_Encryption'
								showActionIndicator
								onPress={() => navigateToScreen('E2EEncryptionSecurityView')}
								testID='security-privacy-view-e2e-encryption'
							/>
							<List.Separator />
						</>
					) : null}
					<List.Item
						title='Screen_lock'
						showActionIndicator
						onPress={navigateToScreenLockConfigView}
						testID='security-privacy-view-screen-lock'
					/>
					<List.Separator />
				</List.Section>

				<List.Section>
					<List.Separator />
					<List.Item
						title='Log_analytics_events'
						testID='security-privacy-view-analytics-events'
						right={() => <Switch value={analyticsEventsState} onValueChange={toggleAnalyticsEvents} />}
						onPress={pressWithToggleHaptic(analyticsEventsState, () => toggleAnalyticsEvents(!analyticsEventsState))}
						additionalAccessibilityLabel={analyticsEventsState}
						accessibilityRole='switch'
					/>
					<List.Separator />
					<List.Item
						title='Send_crash_report'
						testID='security-privacy-view-crash-report'
						right={() => <Switch value={crashReportState} onValueChange={toggleCrashReport} />}
						onPress={pressWithToggleHaptic(crashReportState, () => toggleCrashReport(!crashReportState))}
						additionalAccessibilityLabel={crashReportState}
						accessibilityRole='switch'
					/>
					<List.Separator />
					<List.Info info='Crash_report_disclaimer' />
				</List.Section>
			</List.Container>
		</SafeAreaView>
	);
};

export default SecurityPrivacyView;
