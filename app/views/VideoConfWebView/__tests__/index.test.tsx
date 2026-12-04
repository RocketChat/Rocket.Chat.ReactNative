import { render } from '@testing-library/react-native';

import openLink from '~/lib/methods/helpers/openLink';
import VideoConfWebView from '..';

const CALL_URL = 'https://pexip.example.com/webapp/conference/room?callType=video';

let mockWebViewProps: Record<string, any> = {};

jest.mock('react-native-webview', () => {
	const { View } = jest.requireActual('react-native');
	const MockWebView = (props: Record<string, any>) => {
		mockWebViewProps = props;
		return <View testID='webview' />;
	};
	return { __esModule: true, default: MockWebView };
});
jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useRoute: () => ({ params: { url: CALL_URL } }),
	useNavigation: () => ({ setOptions: jest.fn() })
}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('~/lib/methods/helpers/openLink', () => jest.fn());
jest.mock('~/containers/SafeAreaView', () => {
	const { View } = jest.requireActual('react-native');
	return { __esModule: true, default: View };
});

describe('VideoConfWebView navigation guard', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		render(<VideoConfWebView />);
	});

	it('loads pages from the call origin in place', () => {
		expect(
			mockWebViewProps.onShouldStartLoadWithRequest({ url: 'https://pexip.example.com/webapp/other', isTopFrame: true })
		).toBe(true);
		expect(openLink).not.toHaveBeenCalled();
	});

	it.each([
		['a top frame', true],
		['an unreported frame', undefined]
	])('sends %s on another origin to the browser', (_, isTopFrame) => {
		const target = 'https://evil.example.com/';
		expect(mockWebViewProps.onShouldStartLoadWithRequest({ url: target, isTopFrame })).toBe(false);
		expect(openLink).toHaveBeenCalledWith(target, expect.anything());
	});

	it('lets subframes from other origins load', () => {
		expect(mockWebViewProps.onShouldStartLoadWithRequest({ url: 'https://cdn.example.com/x', isTopFrame: false })).toBe(true);
	});
});
