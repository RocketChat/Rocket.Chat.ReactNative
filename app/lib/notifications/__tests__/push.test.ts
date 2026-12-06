import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import NativePushNotificationModule from '../../native/NativePushNotificationAndroid';
import { removeNotificationsAndBadge } from '..';
import { removeAllNotifications, setNotificationsBadgeCount } from '../push';

jest.mock('../../native/NativePushNotificationAndroid', () => ({
	__esModule: true,
	default: {
		getPendingNotification: jest.fn(() => Promise.resolve(null)),
		clearPendingNotification: jest.fn(),
		dismissNotificationsExceptVideoConfCall: jest.fn(() => Promise.resolve())
	}
}));

const nativeDismiss = NativePushNotificationModule!.dismissNotificationsExceptVideoConfCall as jest.Mock;
const originalOS = Platform.OS;

beforeEach(() => {
	jest.clearAllMocks();
});

afterEach(() => {
	Platform.OS = originalOS;
});

describe('removeNotificationsAndBadge', () => {
	it('never cancels every notification on Android, so a ringing video call survives', async () => {
		Platform.OS = 'android';

		await removeNotificationsAndBadge();

		expect(nativeDismiss).toHaveBeenCalledTimes(1);
		expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled();
		expect(Notifications.setBadgeCountAsync).not.toHaveBeenCalled();
	});

	it('clears notifications and the badge on iOS', async () => {
		Platform.OS = 'ios';

		await removeNotificationsAndBadge();

		expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
		expect(Notifications.setBadgeCountAsync).toHaveBeenCalledWith(0);
		expect(nativeDismiss).not.toHaveBeenCalled();
	});
});

describe('removeAllNotifications', () => {
	it('logs and resolves when the native dismiss rejects on Android', async () => {
		Platform.OS = 'android';
		const error = new Error('dismiss failed');
		nativeDismiss.mockRejectedValueOnce(error);
		const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

		await expect(removeAllNotifications()).resolves.toBeUndefined();

		expect(logSpy).toHaveBeenCalledWith('Failed to dismiss notifications:', error);
		logSpy.mockRestore();
	});
});

describe('setNotificationsBadgeCount', () => {
	it('sets the badge on iOS', async () => {
		Platform.OS = 'ios';

		await setNotificationsBadgeCount(3);

		expect(Notifications.setBadgeCountAsync).toHaveBeenCalledWith(3);
	});
});
