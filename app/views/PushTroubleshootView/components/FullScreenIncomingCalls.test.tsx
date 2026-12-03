import { act, fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import FullScreenIncomingCalls from './FullScreenIncomingCalls';
import { APP_STATE } from '~/actions/actionsTypes';
import i18n from '~/i18n';
import { createMockedStore } from '~/reducers/mockedStore';

const TEST_ID = 'push-troubleshoot-view-allow-full-screen-incoming-calls';

const mockCanUseFullScreenIntent = jest.fn();
const mockOpenFullScreenIntentSettings = jest.fn();
const mockUseMediaCallPermission = jest.fn();
const mockShowErrorAlert = jest.fn();
let mockIsAndroid = true;

jest.mock('~/lib/native/NativeVoip', () => ({
	__esModule: true,
	default: {
		canUseFullScreenIntent: () => mockCanUseFullScreenIntent(),
		openFullScreenIntentSettings: () => mockOpenFullScreenIntentSettings()
	}
}));

jest.mock('~/lib/hooks/useMediaCallPermission/useMediaCallPermission', () => ({
	useMediaCallPermission: () => mockUseMediaCallPermission()
}));

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	get isAndroid() {
		return mockIsAndroid;
	}
}));

jest.mock('~/lib/methods/helpers/info', () => ({
	...jest.requireActual('~/lib/methods/helpers/info'),
	showErrorAlert: (...args: unknown[]) => mockShowErrorAlert(...args)
}));

const setup = () => {
	const store = createMockedStore();
	const utils = render(
		<Provider store={store}>
			<FullScreenIncomingCalls />
		</Provider>
	);
	return { store, ...utils };
};

const sectionTitle = () => i18n.t('Full_screen_incoming_calls');
const granted = () => i18n.t('No_further_action_is_needed');
const notGranted = () => i18n.t('Allow_full_screen_incoming_calls');

describe('FullScreenIncomingCalls', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockIsAndroid = true;
		mockUseMediaCallPermission.mockReturnValue(true);
		mockCanUseFullScreenIntent.mockReturnValue(true);
	});

	it('AC1: shows the section and a disabled "no further action" item when full-screen intent is granted', () => {
		const { getByText, getByTestId } = setup();

		expect(getByText(sectionTitle())).toBeTruthy();
		expect(getByText(granted())).toBeTruthy();

		fireEvent.press(getByTestId(TEST_ID));
		expect(mockShowErrorAlert).not.toHaveBeenCalled();
		expect(mockOpenFullScreenIntentSettings).not.toHaveBeenCalled();
	});

	it('AC2: shows the "Allow" item and opens settings only after confirming the alert', () => {
		mockCanUseFullScreenIntent.mockReturnValue(false);
		const { getByText, getByTestId, queryByText } = setup();

		expect(getByText(notGranted())).toBeTruthy();
		expect(queryByText(granted())).toBeNull();

		fireEvent.press(getByTestId(TEST_ID));

		expect(mockShowErrorAlert).toHaveBeenCalledTimes(1);
		expect(mockShowErrorAlert).toHaveBeenCalledWith(
			i18n.t('Full_screen_incoming_calls_alert_description'),
			i18n.t('Full_screen_incoming_calls_alert_title'),
			expect.any(Function)
		);
		expect(mockOpenFullScreenIntentSettings).not.toHaveBeenCalled();

		const onPress = mockShowErrorAlert.mock.calls[0][2];
		onPress();
		expect(mockOpenFullScreenIntentSettings).toHaveBeenCalledTimes(1);
	});

	it('AC3: re-checks full-screen intent when the app returns to the foreground', () => {
		mockCanUseFullScreenIntent.mockReturnValue(false);
		const { getByText, queryByText, store } = setup();
		expect(getByText(notGranted())).toBeTruthy();

		act(() => {
			store.dispatch({ type: APP_STATE.BACKGROUND });
		});
		mockCanUseFullScreenIntent.mockReturnValue(true);
		act(() => {
			store.dispatch({ type: APP_STATE.FOREGROUND });
		});

		expect(getByText(granted())).toBeTruthy();
		expect(queryByText(notGranted())).toBeNull();
	});

	it('AC3 edge: leaving and returning without a change still shows "Allow"', () => {
		mockCanUseFullScreenIntent.mockReturnValue(false);
		const { getByText, queryByText, store } = setup();

		act(() => {
			store.dispatch({ type: APP_STATE.BACKGROUND });
		});
		act(() => {
			store.dispatch({ type: APP_STATE.FOREGROUND });
		});

		expect(getByText(notGranted())).toBeTruthy();
		expect(queryByText(granted())).toBeNull();
	});

	it('AC4a: renders nothing on iOS', () => {
		mockIsAndroid = false;
		const { queryByText, queryByTestId } = setup();

		expect(queryByText(sectionTitle())).toBeNull();
		expect(queryByTestId(TEST_ID)).toBeNull();
	});

	it('AC4b: renders nothing on Android without media-call permission', () => {
		mockUseMediaCallPermission.mockReturnValue(false);
		const { queryByText, queryByTestId } = setup();

		expect(queryByText(sectionTitle())).toBeNull();
		expect(queryByTestId(TEST_ID)).toBeNull();
	});
});
