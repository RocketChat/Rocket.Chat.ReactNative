import { act, render, waitFor } from '@testing-library/react-native';

import { loginOAuthOrSso } from '~/lib/services/connect';
import { CAS_CALLBACK_MESSAGE, casCallbackScript } from '~/lib/methods/helpers/casLogin';
import AuthenticationWebView from '../AuthenticationWebView';

const server = 'https://server.example';
const ssoToken = 'ssoToken123';

let mockWebViewProps: Record<string, any> = {};
let mockServerVersion = '8.6.0';
const mockNavigation = { setOptions: jest.fn(), pop: jest.fn() };

jest.mock('react-native-webview', () => {
	const { View } = jest.requireActual('react-native');
	const WebView = (props: Record<string, any>) => {
		mockWebViewProps = props;
		return <View />;
	};
	return { WebView };
});
jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useNavigation: () => mockNavigation
}));
jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: (selector: (state: unknown) => unknown) =>
		selector({ server: { server: 'https://server.example', version: mockServerVersion }, settings: {} })
}));
jest.mock('~/lib/services/connect', () => ({ loginOAuthOrSso: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/helpers/navigation/headerActions', () => ({ headerLeftCloseModal: () => ({}) }));

const sendMessage = (url: string, credentialToken: string | null, href = url) =>
	mockWebViewProps.onMessage({
		nativeEvent: { url, data: JSON.stringify({ type: CAS_CALLBACK_MESSAGE, href, credentialToken }) }
	});

const renderScreen = (params: { authType: string; url: string; ssoToken?: string }) =>
	render(<AuthenticationWebView route={{ params } as any} />);

beforeEach(() => {
	jest.clearAllMocks();
	mockServerVersion = '8.6.0';
});

describe('AuthenticationWebView CAS on servers that issue the token', () => {
	it('logs in with the token from the workspace callback page', async () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		sendMessage(`${server}/_cas/${ssoToken}`, 'serverToken');

		expect(loginOAuthOrSso).toHaveBeenCalledWith({ cas: { credentialToken: 'serverToken' } });
		await waitFor(() => expect(mockNavigation.pop).toHaveBeenCalledTimes(1));
	});

	it('logs in when the WebView reports only the page origin, as on Android', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		sendMessage(server, 'serverToken', `${server}/_cas/${ssoToken}`);

		expect(loginOAuthOrSso).toHaveBeenCalledWith({ cas: { credentialToken: 'serverToken' } });
	});

	it('closes the screen without logging in when the callback page is not the workspace one', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		sendMessage(`http://server.example/_cas/${ssoToken}`, 'serverToken');

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).toHaveBeenCalledTimes(1);
	});

	it('ignores messages that are not a CAS callback', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		mockWebViewProps.onMessage({ nativeEvent: { url: `${server}/_cas/${ssoToken}`, data: 'https://server.example/x' } });

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).not.toHaveBeenCalled();
	});

	it('injects the CAS callback script', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		expect(mockWebViewProps.injectedJavaScript).toBe(casCallbackScript);
	});

	describe('with fake timers', () => {
		beforeEach(() => {
			jest.useFakeTimers();
		});

		afterEach(() => {
			jest.useRealTimers();
		});

		it('logs in with the page token even after navigating to the ticket url', () => {
			renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

			mockWebViewProps.onNavigationStateChange({ url: `${server}/_cas/${ssoToken}?ticket=ST-1` });
			sendMessage(`${server}/_cas/${ssoToken}`, 'serverToken');
			act(() => {
				jest.advanceTimersByTime(3500);
			});

			expect(loginOAuthOrSso).toHaveBeenCalledTimes(1);
			expect(loginOAuthOrSso).toHaveBeenCalledWith({ cas: { credentialToken: 'serverToken' } });
		});
	});

	it('ignores a CAS message with no page address', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		mockWebViewProps.onMessage({ nativeEvent: { url: server, data: JSON.stringify({ type: CAS_CALLBACK_MESSAGE }) } });

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).not.toHaveBeenCalled();
	});
	it('keeps the screen open on a CAS sign-in form under /_cas/, then logs in from the callback', () => {
		renderScreen({ authType: 'cas', url: 'https://idp.example/_cas/login', ssoToken });

		sendMessage('https://idp.example/_cas/login', null);
		expect(mockNavigation.pop).not.toHaveBeenCalled();

		sendMessage(`${server}/_cas/${ssoToken}`, 'serverToken');
		expect(loginOAuthOrSso).toHaveBeenCalledWith({ cas: { credentialToken: 'serverToken' } });
	});

	it('ignores a callback for another login attempt', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		sendMessage(`${server}/_cas/otherToken`, 'T');

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).not.toHaveBeenCalled();
	});

	it('ignores a valid message after a rejected one', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		sendMessage(`http://server.example/_cas/${ssoToken}`, 'T');
		sendMessage(`${server}/_cas/${ssoToken}`, 'T');

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).toHaveBeenCalledTimes(1);
	});

	it('does nothing without an ssoToken', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login' });

		sendMessage(`${server}/_cas/x`, 'T');

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).not.toHaveBeenCalled();
	});

	it('keeps SAML logging in from its redirect', () => {
		renderScreen({ authType: 'saml', url: 'https://idp.example/login', ssoToken });

		mockWebViewProps.onNavigationStateChange({ url: `${server}/?saml_idp_credentialToken=abc` });

		expect(loginOAuthOrSso).toHaveBeenCalledWith({ credentialToken: 'abc', saml: true });
	});

	it('keeps the iframe script for iframe login', () => {
		renderScreen({ authType: 'iframe', url: 'https://iframe.example/login' });

		expect(mockWebViewProps.injectedJavaScript).toContain('history.pushState');
		expect(mockWebViewProps.injectedJavaScript).not.toBe(casCallbackScript);
	});
});

describe('AuthenticationWebView CAS on servers up to 8.5.6', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockServerVersion = '8.5.6';
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('injects no script', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });

		expect(mockWebViewProps.injectedJavaScript).toBeUndefined();
	});

	it('logs in with the ssoToken when a message reports the ticket url', () => {
		renderScreen({ authType: 'cas', url: 'https://cas.example/login', ssoToken });
		const ticketUrl = `${server}/_cas/${ssoToken}?ticket=ST-1`;

		mockWebViewProps.onMessage({ nativeEvent: { url: ticketUrl, data: ticketUrl } });
		act(() => {
			jest.advanceTimersByTime(3500);
		});

		expect(loginOAuthOrSso).toHaveBeenCalledWith({ cas: { credentialToken: ssoToken } });
	});
});
