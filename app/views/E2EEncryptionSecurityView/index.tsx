import { useLayoutEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useDispatch } from 'react-redux';
import { useNavigation } from '@react-navigation/native';

import I18n from '~/i18n';
import log, { events, logEvent } from '~/lib/methods/helpers/log';
import { useTheme } from '~/theme';
import SafeAreaView from '~/containers/SafeAreaView';
import KeyboardView from '~/containers/KeyboardView';
import scrollPersistTaps from '~/lib/methods/helpers/scrollPersistTaps';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';
import { useScrollBottomInset } from '~/lib/hooks/useScrollBottomInset';
import Button from '~/containers/Button';
import { logout } from '~/actions/login';
import { showConfirmationAlert, showErrorAlert } from '~/lib/methods/helpers/info';
import { e2eResetOwnKey } from '~/lib/services/restApi';
import { isTwoFactorCancelled } from '~/lib/services/twoFactor/twoFactorCancelled';
import { type SettingsStackParamList } from '~/stacks/types';
import ChangePassword from './ChangePassword';
import { styles } from './styles';

const E2EEncryptionSecurityView = () => {
	const navigation = useNavigation<NativeStackNavigationProp<SettingsStackParamList, 'E2EEncryptionSecurityView'>>();
	const { colors } = useTheme();
	const dispatch = useDispatch();
	const bottom = useScrollBottomInset();

	useLayoutEffect(() => {
		navigation.setOptions({
			title: I18n.t('E2E_Encryption')
		});
	}, [navigation]);

	const resetOwnKey = () => {
		showConfirmationAlert({
			title: I18n.t('Are_you_sure_question_mark'),
			message: I18n.t('E2E_encryption_reset_message'),
			confirmationText: I18n.t('E2E_encryption_reset_confirmation'),
			onPress: async () => {
				logEvent(events.E2E_SEC_RESET_OWN_KEY);
				try {
					const res = await e2eResetOwnKey();

					if (res?.success === true) {
						dispatch(logout());
					}
				} catch (e) {
					if (isTwoFactorCancelled(e)) {
						return;
					}
					log(e);
					showErrorAlert(I18n.t('E2E_encryption_reset_error'));
				}
			}
		});
	};

	return (
		<KeyboardView backgroundColor={colors.surfaceTint}>
			<SafeAreaView testID='e2e-encryption-security-view' style={{ backgroundColor: colors.surfaceTint }}>
				<ScrollView
					contentContainerStyle={[styles.container, { paddingBottom: Math.max(24, bottom) }]}
					contentInsetAdjustmentBehavior={nativeHeaderContentInset}
					{...scrollPersistTaps}>
					<ChangePassword />
					<Text style={[styles.title, { color: colors.fontTitlesLabels }]}>{I18n.t('E2E_encryption_reset_title')}</Text>
					<View style={styles.content}>
						<Text style={[styles.description, { color: colors.fontDefault }]}>{I18n.t('Reset_E2EE_Password_Description')}</Text>
						<Button
							onPress={resetOwnKey}
							title={I18n.t('E2E_encryption_reset_button')}
							type='primary'
							testID='e2e-encryption-security-view-reset-key'
						/>
					</View>
				</ScrollView>
			</SafeAreaView>
		</KeyboardView>
	);
};

export default E2EEncryptionSecurityView;
