import { StackActions } from '@react-navigation/native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { type ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import openLink from '~/lib/methods/helpers/openLink';
import VideoConfWebView from '..';

const CALL_URL = 'https://pexip.example.com/webapp/conference/room?callType=video';

let mockWebViewProps: Record<string, any> = {};
let mockIsIOS = true;
const mockNavigation = { setOptions: jest.fn(), dispatch: jest.fn() };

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
	useNavigation: () => mockNavigation
}));
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));
jest.mock('~/lib/methods/helpers/openLink', () => jest.fn());
jest.mock('~/containers/SafeAreaView', () => {
	const { View } = jest.requireActual('react-native');
	return { __esModule: true, default: View };
});
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperty({ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') }, 'isIOS', { get: () => mockIsIOS })
);
jest.mock('~/containers/Header/components/HeaderButton', () => {
	const ReactActual = jest.requireActual('react');
	return {
		Container: ({ children }: { children: ReactNode }) => children,
		Item: ({ onPress, testID }: { onPress: () => void; testID: string }) => ReactActual.createElement('Item', { onPress, testID })
	};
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

describe('VideoConfWebView', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockIsIOS = true;
	});

	it('loads the call url in a webview that can run the call', () => {
		render(<VideoConfWebView />);

		expect(mockWebViewProps).toMatchObject({
			source: { uri: CALL_URL },
			domStorageEnabled: true,
			allowsInlineMediaPlayback: true,
			mediaCapturePermissionGrantType: 'grantIfSameHostElseDeny'
		});
	});

	it.each([true, false])('requires a user action to play media only on iOS (isIOS=%s)', isIOS => {
		mockIsIOS = isIOS;
		render(<VideoConfWebView />);

		expect(mockWebViewProps.mediaPlaybackRequiresUserAction).toBe(isIOS);
	});

	it('keeps the webview above the bottom safe area', () => {
		(useSafeAreaInsets as jest.Mock).mockReturnValueOnce({ top: 0, right: 0, bottom: 34, left: 0 });
		render(<VideoConfWebView />);

		expect(mockWebViewProps.style).toContainEqual({ marginBottom: 34 });
	});

	it('keeps the screen awake', () => {
		render(<VideoConfWebView />);

		expect(useKeepAwake).toHaveBeenCalled();
	});

	it('titles the screen and closes it from the header', () => {
		render(<VideoConfWebView />);
		const { title, headerLeft } = mockNavigation.setOptions.mock.calls[0][0];
		expect(title).toBe('Video call');

		render(headerLeft());
		fireEvent.press(screen.getByTestId('video-conf-webview-close'));

		expect(mockNavigation.dispatch).toHaveBeenCalledWith(StackActions.pop());
	});
});
