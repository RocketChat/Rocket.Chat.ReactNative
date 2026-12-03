import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import NativePushNotificationModule from '../native/NativePushNotificationAndroid';
import { removeAllNotifications, setNotificationsBadgeCount } from './push';

jest.mock('../native/NativePushNotificationAndroid', () => ({
	__esModule: true,
	default: {
		getPendingNotification: jest.fn(() => Promise.resolve(null)),
		clearPendingNotification: jest.fn(),
		dismissNotificationsExceptIncomingCalls: jest.fn(() => Promise.resolve())
	}
}));

const nativeDismiss = NativePushNotificationModule!.dismissNotificationsExceptIncomingCalls as jest.Mock;
const originalOS = Platform.OS;

describe('removeAllNotifications', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	afterEach(() => {
		Platform.OS = originalOS;
	});

	it('keeps the incoming call notification on Android', async () => {
		Platform.OS = 'android';

		await removeAllNotifications();

		expect(nativeDismiss).toHaveBeenCalledTimes(1);
		expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled();
	});

	it('logs and resolves when the native dismiss rejects on Android', async () => {
		Platform.OS = 'android';
		const error = new Error('dismiss failed');
		nativeDismiss.mockRejectedValueOnce(error);
		const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

		await expect(removeAllNotifications()).resolves.toBeUndefined();

		expect(logSpy).toHaveBeenCalledWith('Failed to dismiss notifications:', error);
		expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled();
		logSpy.mockRestore();
	});

	it('dismisses every delivered notification on iOS', async () => {
		Platform.OS = 'ios';

		await removeAllNotifications();

		expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
		expect(nativeDismiss).not.toHaveBeenCalled();
	});
});

describe('setNotificationsBadgeCount', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	afterEach(() => {
		Platform.OS = originalOS;
	});

	it('does not touch the badge on Android', async () => {
		Platform.OS = 'android';

		await setNotificationsBadgeCount();

		expect(Notifications.setBadgeCountAsync).not.toHaveBeenCalled();
	});

	it('sets the badge on iOS', async () => {
		Platform.OS = 'ios';

		await setNotificationsBadgeCount(3);

		expect(Notifications.setBadgeCountAsync).toHaveBeenCalledWith(3);
	});
});
