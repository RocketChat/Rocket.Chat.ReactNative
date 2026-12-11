import { render } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { setUser } from '~/actions/login';
import { selectServerRequest } from '~/actions/server';
import { mockedStore } from '~/reducers/mockedStore';
import AdminPanelView from '../index';

const SERVER = 'https://open.rocket.chat';

let mockWebViewProps: Record<string, any> = {};

jest.mock('react-native-webview', () => {
	const { forwardRef, useEffect } = jest.requireActual('react');
	const { View } = jest.requireActual('react-native');

	const MockWebView = forwardRef((props: Record<string, any>, ref: unknown) => {
		useEffect(() => {
			mockWebViewProps = props;
		});
		return <View ref={ref} testID='admin-panel-webview' />;
	});

	return { __esModule: true, WebView: MockWebView };
});

jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useNavigation: () => ({ setOptions: jest.fn() })
}));

const mount = () =>
	render(
		<Provider store={mockedStore}>
			<AdminPanelView />
		</Provider>
	);

describe('AdminPanelView', () => {
	beforeEach(() => {
		mockWebViewProps = {};
		mockedStore.dispatch(setUser({ id: 'uid1', token: 'tok1' }));
	});

	it('hands the session to the 9.x web client before its content loads', () => {
		mockedStore.dispatch(selectServerRequest(SERVER, '9.0.0'));
		mount();
		expect(mockWebViewProps.injectedJavaScriptBeforeContentLoaded).toContain('Meteor.loginToken');
		expect(mockWebViewProps.injectedJavaScriptBeforeContentLoaded).toContain('"tok1"');
		expect(mockWebViewProps.injectedJavaScriptBeforeContentLoaded).toContain('"uid1"');
		expect(mockWebViewProps.injectedJavaScript).toBe('true;');
	});

	it('leaves servers before 9.x to the Meteor login script', () => {
		mockedStore.dispatch(selectServerRequest(SERVER, '8.9.0'));
		mount();
		expect(mockWebViewProps.injectedJavaScriptBeforeContentLoaded).toBe('true;');
		expect(mockWebViewProps.injectedJavaScript).toContain('Meteor.loginWithToken');
	});
});
