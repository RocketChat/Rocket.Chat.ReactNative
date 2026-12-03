import { type ReactElement, useEffect, useState } from 'react';

import * as List from '~/containers/List';
import i18n from '~/i18n';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useMediaCallPermission } from '~/lib/hooks/useMediaCallPermission/useMediaCallPermission';
import NativeVoipModule from '~/lib/native/NativeVoip';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import { useTheme } from '~/theme';
import StatusDot from './StatusDot';

function FullScreenIncomingCalls(): ReactElement | null {
	const { colors } = useTheme();
	const canReceiveCalls = useMediaCallPermission();
	const foreground = useAppSelector(state => state.app.foreground);
	const [enabled, setEnabled] = useState(() => (isAndroid ? NativeVoipModule.canUseFullScreenIntent() : true));

	// Re-check when returning from system settings.
	useEffect(() => {
		if (foreground && isAndroid) {
			setEnabled(NativeVoipModule.canUseFullScreenIntent());
		}
	}, [foreground]);

	if (!isAndroid || !canReceiveCalls) return null;

	const alertFullScreenIntentSettings = () => {
		if (enabled) return;
		showErrorAlert(i18n.t('Full_screen_incoming_calls_alert_description'), i18n.t('Full_screen_incoming_calls_alert_title'), () =>
			NativeVoipModule.openFullScreenIntentSettings()
		);
	};

	return (
		<List.Section
			title='Full_screen_incoming_calls'
			headerTrailing={<StatusDot color={enabled ? colors.userPresenceOnline : colors.userPresenceBusy} />}>
			<List.Separator />
			<List.Item
				title={enabled ? 'No_further_action_is_needed' : 'Allow_full_screen_incoming_calls'}
				onPress={alertFullScreenIntentSettings}
				testID='push-troubleshoot-view-allow-full-screen-incoming-calls'
				disabled={enabled}
			/>
			<List.Separator />
		</List.Section>
	);
}

export default FullScreenIncomingCalls;
