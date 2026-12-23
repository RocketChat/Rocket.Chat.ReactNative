import 'react-native-gesture-handler';
import 'react-native-console-time-polyfill';
import { AppRegistry, LogBox, PermissionsAndroid, Platform } from 'react-native';
import RNCallKeep from 'react-native-callkeep';
import DeviceInfo from 'react-native-device-info';

import { name as appName } from '../app.json';

if (__DEV__ || process.env.APPDUCT_ENABLED === '1') {
	require('./lib/appduct');
}

if (process.env.USE_STORYBOOK === 'true') {
	AppRegistry.registerComponent(appName, () => require('../.rnstorybook/index').default);
} else {
	if (!__DEV__) {
		console.log = () => {};
		console.time = () => {};
		console.timeLog = () => {};
		console.timeEnd = () => {};
		console.warn = () => {};
		console.count = () => {};
		console.countReset = () => {};
		console.error = () => {};
		console.info = () => {};
	}

	LogBox.ignoreAllLogs();

	const supportsTelecom =
		Platform.OS === 'android' &&
		(DeviceInfo.hasSystemFeatureSync('android.software.telecom') ||
			DeviceInfo.hasSystemFeatureSync('android.software.connectionservice'));

	if (supportsTelecom) {
		const options = {
			ios: { appName },
			android: {
				alertTitle: 'Permissions required',
				alertDescription: 'This application needs to access your phone accounts',
				cancelButton: 'Cancel',
				okButton: 'Ok',
				imageName: 'phone_account_icon',
				additionalPermissions: [PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO],
				foregroundService: {
					channelId: 'chat.rocket.reactnative',
					channelName: 'Rocket.Chat',
					notificationTitle: 'Voice call is running on background'
				},
				selfManaged: true
			}
		};

		RNCallKeep.setup(options)
			.then(() => {
				console.log('RNCallKeep setup successful');
				RNCallKeep.canMakeMultipleCalls(false);
			})
			.catch(error => {
				console.error('Error setting up RNCallKeep:', error);
			});
	}

	AppRegistry.registerComponent(appName, () => require('./index').default);
}
