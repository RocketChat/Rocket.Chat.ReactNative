import type { ReactNode } from 'react';
import { Linking } from 'react-native';
import { render, screen, waitFor } from '@testing-library/react-native';

import DefaultBrowserView from '../index';

jest.mock('react-native/Libraries/Linking/Linking', () => {
	const linking = {
		canOpenURL: jest.fn((url: string) => Promise.resolve(url === 'microsoft-edge-https:')),
		openURL: jest.fn()
	};
	return { ...linking, default: linking };
});

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn() }) }));

jest.mock('~/containers/List', () => {
	const { createElement } = require('react');
	const { Text, View } = require('react-native');
	const Container = ({ children }: { children: ReactNode }) => createElement(View, null, children);
	const Section = ({ children }: { children: ReactNode }) => createElement(View, null, children);
	const Radio = ({ title, testID }: { title: string; testID: string }) => createElement(Text, { testID }, title);

	return { Container, Section, Separator: () => null, Radio };
});

jest.mock('~/containers/SafeAreaView', () => {
	const { createElement } = require('react');
	const { View } = require('react-native');
	return ({ children, testID }: { children: ReactNode; testID: string }) => createElement(View, { testID }, children);
});

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({ isIOS: true }));

jest.mock('~/lib/methods/userPreferences', () => ({
	__esModule: true,
	default: { getString: () => null, setString: jest.fn() }
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	events: { DB_CHANGE_DEFAULT_BROWSER: 'db_change_default_browser', DB_CHANGE_DEFAULT_BROWSER_F: 'db_change_default_browser_f' },
	logEvent: jest.fn()
}));

describe('DefaultBrowserView', () => {
	it('lists Microsoft Edge when its iOS URL scheme is available', async () => {
		render(<DefaultBrowserView />);

		await waitFor(() => expect(screen.getByText('Microsoft Edge')).toBeTruthy());

		expect(Linking.canOpenURL).toHaveBeenCalledWith('microsoft-edge-https:');
		expect(screen.queryByText('Chrome')).toBeNull();
	});
});
