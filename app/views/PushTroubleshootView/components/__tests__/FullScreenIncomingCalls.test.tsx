import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import FullScreenIncomingCalls from '../FullScreenIncomingCalls';
import i18n from '~/i18n';
import { colors } from '~/lib/constants/colors';

const TEST_ID = 'push-troubleshoot-view-allow-full-screen-incoming-calls';

const mockUseFullScreenIntentAccess = jest.fn();
const mockOpenFullScreenIntentSettings = jest.fn();
const mockShowErrorAlert = jest.fn();

jest.mock('../../hooks/useFullScreenIntentAccess', () => ({
	useFullScreenIntentAccess: () => mockUseFullScreenIntentAccess()
}));

jest.mock('~/lib/native/NativeVoip', () => ({
	__esModule: true,
	default: {
		openFullScreenIntentSettings: () => mockOpenFullScreenIntentSettings()
	}
}));

jest.mock('~/lib/methods/helpers/info', () => ({
	...jest.requireActual('~/lib/methods/helpers/info'),
	showErrorAlert: (...args: unknown[]) => mockShowErrorAlert(...args)
}));

const dotColors = (node: any, out: string[] = []): string[] => {
	if (!node) return out;
	if (Array.isArray(node)) {
		node.forEach(child => dotColors(child, out));
		return out;
	}
	const background = node.props?.style ? StyleSheet.flatten(node.props.style)?.backgroundColor : undefined;
	if (background === colors.light.userPresenceOnline || background === colors.light.userPresenceBusy) out.push(background);
	dotColors(node.children, out);
	return out;
};

const isDisabled = (element: any) => {
	for (let node = element; node; node = node.parent) {
		if (node.props?.disabled === true || node.props?.accessibilityState?.disabled === true) return true;
	}
	return false;
};

describe('FullScreenIncomingCalls', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('shows a green dot and a disabled "no further action" item when access is granted', () => {
		mockUseFullScreenIntentAccess.mockReturnValue(true);
		const utils = render(<FullScreenIncomingCalls />);

		expect(utils.getByText(i18n.t('Full_screen_incoming_calls'))).toBeTruthy();
		expect(utils.getByText(i18n.t('No_further_action_is_needed'))).toBeTruthy();
		expect(dotColors(utils.toJSON())).toEqual([colors.light.userPresenceOnline]);
		expect(isDisabled(utils.getByTestId(TEST_ID))).toBe(true);

		fireEvent.press(utils.getByTestId(TEST_ID));
		expect(mockShowErrorAlert).not.toHaveBeenCalled();
		expect(mockOpenFullScreenIntentSettings).not.toHaveBeenCalled();
	});

	it('shows a red dot and an "Allow" item that opens settings only after the alert is confirmed', () => {
		mockUseFullScreenIntentAccess.mockReturnValue(false);
		const utils = render(<FullScreenIncomingCalls />);

		expect(utils.getByText(i18n.t('Allow_full_screen_incoming_calls'))).toBeTruthy();
		expect(utils.queryByText(i18n.t('No_further_action_is_needed'))).toBeNull();
		expect(dotColors(utils.toJSON())).toEqual([colors.light.userPresenceBusy]);
		expect(isDisabled(utils.getByTestId(TEST_ID))).toBe(false);

		fireEvent.press(utils.getByTestId(TEST_ID));

		expect(mockShowErrorAlert).toHaveBeenCalledTimes(1);
		expect(mockShowErrorAlert).toHaveBeenCalledWith(
			i18n.t('Full_screen_incoming_calls_alert_description'),
			i18n.t('Full_screen_incoming_calls_alert_title'),
			expect.any(Function)
		);
		expect(mockOpenFullScreenIntentSettings).not.toHaveBeenCalled();

		mockShowErrorAlert.mock.calls[0][2]();
		expect(mockOpenFullScreenIntentSettings).toHaveBeenCalledTimes(1);
	});
});
