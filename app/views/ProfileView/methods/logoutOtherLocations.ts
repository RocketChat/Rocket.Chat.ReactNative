import I18n from '~/i18n';
import { showToast } from '~/lib/methods/helpers/showToast';
import { showConfirmationAlert } from '~/lib/methods/helpers/info';
import { events, logEvent } from '~/lib/methods/helpers/log';
import { logoutOtherLocations as logoutOtherLocationsService } from '~/lib/services/restApi';
import { isTwoFactorCancelled } from '~/lib/services/twoFactor/twoFactorCancelled';

const logoutOtherLocations = () => {
	logEvent(events.PL_OTHER_LOCATIONS);
	showConfirmationAlert({
		message: I18n.t('You_will_be_logged_out_from_other_locations'),
		confirmationText: I18n.t('Logout'),
		onPress: async () => {
			try {
				await logoutOtherLocationsService();
				showToast(I18n.t('Logged_out_of_other_clients_successfully'));
			} catch (e) {
				if (isTwoFactorCancelled(e)) {
					return;
				}
				logEvent(events.PL_OTHER_LOCATIONS_F);
				showToast(I18n.t('Logout_failed'));
			}
		}
	});
};

export default logoutOtherLocations;
