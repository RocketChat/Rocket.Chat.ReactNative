import { act, fireEvent, screen } from '@testing-library/react-native';

import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';
import { mockAndroidDialog, renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);
jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	__esModule: true,
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isAndroid: false
}));

const deviceInfoMock = jest.requireMock('~/lib/methods/helpers/deviceInfo');
const element = { type: 'time_picker', actionId: 'when' } as unknown as IElement;
const label = () => screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel;

const renderPicker = () => {
	const action = jest.fn().mockResolvedValue(true);
	renderWithActionSheet(<TimePicker element={element} value='09:30' action={action} loading={false} error='' />);
	return action;
};

afterEach(() => {
	deviceInfoMock.isAndroid = false;
});

describe('UIKit TimePicker with an Invalid Date from the native picker', () => {
	test('an Android set carrying an Invalid Date sends nothing and keeps the shown time', async () => {
		deviceInfoMock.isAndroid = true;
		const dialog = mockAndroidDialog();
		const action = renderPicker();

		fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
		await dialog.set(new Date(NaN));

		expect(action).not.toHaveBeenCalled();
		expect(label()).toBe('9:30 AM');
	});

	test('an iOS wheel change to an Invalid Date is ignored, so Confirm sends the time the wheel opened on', async () => {
		const action = renderPicker();

		fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
		await act(async () => {
			fireEvent(screen.getByTestId('uikit-time-picker-when-native'), 'onValueChange', {}, new Date(NaN));
		});
		await act(async () => {
			fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm'));
		});

		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith({ value: '09:30' });
		expect(label()).toBe('9:30 AM');
	});
});
