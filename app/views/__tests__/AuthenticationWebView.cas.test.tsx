import { render } from '@testing-library/react-native';

import { loginOAuthOrSso } from '~/lib/services/connect';
import { CAS_CALLBACK_MESSAGE } from '~/lib/methods/helpers/casLogin';
import AuthenticationWebView from '../AuthenticationWebView';

const server = 'https://server.example';
const ssoToken = 'ssoToken123';

let mockWebViewProps: Record<string, any> = {};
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
		selector({ server: { server: 'https://server.example', version: '8.6.0' }, settings: {} })
}));
jest.mock('~/lib/services/connect', () => ({ loginOAuthOrSso: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/helpers/navigation/headerActions', () => ({ headerLeftCloseModal: () => ({}) }));

const sendMessage = (url: string, credentialToken: string | null, href = url) =>
	mockWebViewProps.onMessage({
		nativeEvent: { url, data: JSON.stringify({ type: CAS_CALLBACK_MESSAGE, href, credentialToken }) }
	});

describe('AuthenticationWebView CAS callback', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		render(<AuthenticationWebView route={{ params: { authType: 'cas', url: 'https://cas.example/login', ssoToken } } as any} />);
	});

	it('logs in with the token from the workspace callback page', async () => {
		await sendMessage(`${server}/_cas/${ssoToken}`, 'serverToken');

		expect(loginOAuthOrSso).toHaveBeenCalledWith({ cas: { credentialToken: 'serverToken' } });
		expect(mockNavigation.pop).toHaveBeenCalledTimes(1);
	});

	it('logs in when the WebView reports only the page origin, as on Android', async () => {
		await sendMessage(server, 'serverToken', `${server}/_cas/${ssoToken}`);

		expect(loginOAuthOrSso).toHaveBeenCalledWith({ cas: { credentialToken: 'serverToken' } });
	});

	it('closes the screen without logging in when the callback page is not the workspace one', () => {
		sendMessage(`http://server.example/_cas/${ssoToken}`, 'serverToken');

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).toHaveBeenCalledTimes(1);
	});

	it('ignores messages that are not a CAS callback', () => {
		mockWebViewProps.onMessage({ nativeEvent: { url: `${server}/_cas/${ssoToken}`, data: 'https://server.example/x' } });

		expect(loginOAuthOrSso).not.toHaveBeenCalled();
		expect(mockNavigation.pop).not.toHaveBeenCalled();
	});
});
