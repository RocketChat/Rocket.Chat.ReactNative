import { render } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import PushTroubleshootView from '..';
import { createMockedStore } from '~/reducers/mockedStore';

let mockIsAndroid = true;

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	__esModule: true,
	get isAndroid() {
		return mockIsAndroid;
	},
	get isIOS() {
		return !mockIsAndroid;
	}
}));

jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useFocusEffect: jest.fn()
}));

jest.mock('../components/FullScreenIncomingCalls', () => () => {
	const { Text: MockText } = jest.requireActual('react-native');
	return <MockText>full-screen-incoming-calls</MockText>;
});
jest.mock('../components/DeviceNotificationSettings', () => () => null);
jest.mock('../components/PushGatewayConnection', () => () => null);
jest.mock('../components/NotificationDelay', () => () => null);

const renderView = () =>
	render(
		<Provider store={createMockedStore()}>
			<PushTroubleshootView navigation={{ setOptions: jest.fn() } as any} />
		</Provider>
	);

describe('PushTroubleshootView', () => {
	it('shows the full-screen incoming calls section on Android', () => {
		mockIsAndroid = true;
		expect(renderView().queryByText('full-screen-incoming-calls')).toBeTruthy();
	});

	it('hides the full-screen incoming calls section on iOS', () => {
		mockIsAndroid = false;
		expect(renderView().queryByText('full-screen-incoming-calls')).toBeNull();
	});
});
