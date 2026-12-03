import { act, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { selectServerRequest } from '~/actions/server';
import openLink from '~/lib/methods/helpers/openLink';
import { usePexipCallStore } from '~/lib/services/videoConf/usePexipCallStore';
import { mockedStore } from '~/reducers/mockedStore';
import PexipCall from '..';

const SERVER = 'https://open.rocket.chat';
const CALL_URL = 'https://pexip.example.com/webapp/m/room';
let mockLoopbackUrl: string | null = null;
let mockWebViewProps: Record<string, any> = {};

jest.mock('react-native-webview', () => {
	const { useEffect } = jest.requireActual('react');
	const { View } = jest.requireActual('react-native');
	const MockWebView = (props: Record<string, any>) => {
		useEffect(() => {
			mockWebViewProps = props;
		});
		return <View testID='pexip-webview' />;
	};
	return { __esModule: true, default: MockWebView };
});
jest.mock('expo-keep-awake', () => ({
	activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
	deactivateKeepAwake: jest.fn()
}));
jest.mock('~/lib/methods/helpers/openLink', () => jest.fn());
jest.mock('../PexipCallTopBar', () => ({ PexipCallTopBar: () => null }));
jest.mock('../usePexipPresenceLease', () => ({ usePexipPresenceLease: jest.fn() }));
jest.mock('../usePexipLoopbackUrl', () => ({
	usePexipLoopbackUrl: (call: { url: string } | null) => ({
		url: mockLoopbackUrl ?? call?.url ?? null,
		loading: false,
		onTlsError: jest.fn()
	})
}));

const renderCall = () => {
	render(
		<Provider store={mockedStore}>
			<PexipCall />
		</Provider>
	);
	act(() => {
		usePexipCallStore.getState().open({ callId: 'call-1', url: CALL_URL, rid: 'GENERAL', server: SERVER });
	});
};

const navigate = (url: string, isTopFrame?: boolean) => mockWebViewProps.onShouldStartLoadWithRequest({ url, isTopFrame });

describe('PexipCall navigation', () => {
	beforeAll(() => {
		mockedStore.dispatch(selectServerRequest(SERVER, '8.0.0'));
	});

	beforeEach(() => {
		jest.clearAllMocks();
		mockLoopbackUrl = null;
		mockWebViewProps = {};
		usePexipCallStore.getState().leave();
	});

	afterEach(() => {
		act(() => usePexipCallStore.getState().leave());
	});

	it('loads pages on the call origin', () => {
		renderCall();

		expect(navigate('https://pexip.example.com/webapp/conference', true)).toBe(true);
		expect(openLink).not.toHaveBeenCalled();
	});

	it('opens another origin in the browser instead of the call', () => {
		renderCall();

		expect(navigate('https://evil.example.com/', true)).toBe(false);
		expect(openLink).toHaveBeenCalledWith('https://evil.example.com/', expect.anything());
	});

	it('treats a navigation without the frame flag as a top frame', () => {
		renderCall();

		expect(navigate('https://evil.example.com/')).toBe(false);
	});

	it('lets inner frames load', () => {
		renderCall();

		expect(navigate('https://cdn.example.com/frame', false)).toBe(true);
		expect(openLink).not.toHaveBeenCalled();
	});

	it('opens popups in the browser', () => {
		renderCall();

		mockWebViewProps.onOpenWindow({ nativeEvent: { targetUrl: 'https://pexip.example.com/help' } });

		expect(openLink).toHaveBeenCalledWith('https://pexip.example.com/help', expect.anything());
	});

	it('ignores popups that are not web pages', () => {
		renderCall();

		mockWebViewProps.onOpenWindow({ nativeEvent: { targetUrl: 'javascript:alert(1)' } });

		expect(openLink).not.toHaveBeenCalled();
	});

	it('loads pages on the loopback origin serving the call', () => {
		mockLoopbackUrl = 'http://127.0.0.1:52011/webapp/m/room';
		renderCall();

		expect(mockWebViewProps.source).toEqual({ uri: mockLoopbackUrl });
		expect(navigate('http://127.0.0.1:52011/webapp/conference', true)).toBe(true);
	});
});
