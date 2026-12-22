import { Linking } from 'react-native';

import UserPreferences from '~/lib/methods/userPreferences';
import openLink from '../openLink';

jest.mock('react-native/Libraries/Linking/Linking', () => {
	const linking = { openURL: jest.fn() };
	return { ...linking, default: linking };
});

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));

jest.mock('~/lib/methods/userPreferences', () => ({
	__esModule: true,
	default: { getString: jest.fn() }
}));

jest.mock('../log', () => ({
	__esModule: true,
	default: jest.fn()
}));

describe('openLink with Microsoft Edge selected', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(UserPreferences.getString).mockReturnValue('Microsoft Edge');
	});

	it('opens secure links with the Microsoft Edge HTTPS scheme', async () => {
		await openLink('https://example.com/path');

		expect(Linking.openURL).toHaveBeenCalledWith('microsoft-edge-https://example.com/path');
	});

	it('opens insecure links with the Microsoft Edge HTTP scheme', async () => {
		await openLink('http://example.com/path');

		expect(Linking.openURL).toHaveBeenCalledWith('microsoft-edge-http://example.com/path');
	});

	it('leaves non-HTTP(S) links unchanged', async () => {
		const url = 'zoomus://zoom.us/join?confno=123';

		await openLink(url);

		expect(Linking.openURL).toHaveBeenCalledWith(url);
	});
});
