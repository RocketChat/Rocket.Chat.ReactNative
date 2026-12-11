import * as WebBrowser from 'expo-web-browser';

import Navigation from '~/lib/navigation/appNavigation';
import { onPressCas, onPressGoogle } from '../serviceLogin';

jest.mock('expo-web-browser', () => ({
	openAuthSessionAsync: jest.fn(() => Promise.resolve({ type: 'dismiss' }))
}));

jest.mock('~/lib/services/connect', () => ({
	loginOAuthOrSso: jest.fn()
}));

jest.mock('~/lib/navigation/appNavigation', () => ({ __esModule: true, default: { navigate: jest.fn() } }));

const service = {
	_id: 'google',
	name: 'google',
	service: 'google',
	authType: 'oauth',
	buttonColor: '#fff',
	buttonLabelColor: '#000',
	clientConfig: { provider: 'google' },
	serverURL: '',
	authorizePath: '',
	clientId: 'client-id',
	scope: ''
} as const;

describe('onPressGoogle', () => {
	it('opens the Google OAuth URL with prompt=select_account', () => {
		onPressGoogle({ service, server: 'https://mpbila.qa.rocket.chat' });

		const url = (WebBrowser.openAuthSessionAsync as jest.Mock).mock.calls[0][0];
		expect(url).toContain('accounts.google.com/o/oauth2/auth');
		expect(url).toContain('prompt=select_account');
	});
});

describe('onPressCas', () => {
	it('opens the CAS login with the workspace callback for the same ssoToken', () => {
		onPressCas({ casLoginUrl: 'https://cas.example/login', server: 'https://server.example' });

		const [screen, params] = (Navigation.navigate as jest.Mock).mock.calls[0];
		expect(screen).toBe('AuthenticationWebView');
		expect(params.authType).toBe('cas');
		expect(params.url).toBe(`https://cas.example/login?service=https://server.example/_cas/${params.ssoToken}`);
	});
});
