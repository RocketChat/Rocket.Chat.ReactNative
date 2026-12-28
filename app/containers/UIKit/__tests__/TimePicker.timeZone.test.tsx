/**
 * @jest-environment ./jest/timeZoneEnvironment.js
 * @jest-environment-options {"timeZone": "Asia/Kolkata"}
 */
import DateTimePicker from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { TimePicker, toTimeValue } from '../TimePicker';
import { parseTime } from '../utils';
import { type IElement } from '../interfaces';
import { renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);

const element = { type: 'time_picker', actionId: 'when' } as unknown as IElement;

const renderPicker = (value = '') => {
	const action = jest.fn().mockResolvedValue(true);
	renderWithActionSheet(<TimePicker element={element} action={action} loading={false} value={value} error='' />);
	return action;
};

const confirm = () => act(async () => fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm')));

describe('UIKit TimePicker in a time zone away from UTC', () => {
	afterEach(() => jest.useRealTimers());

	test('runs in Asia/Kolkata', () => {
		expect(new Date(Date.UTC(2024, 2, 10, 3, 0)).getHours()).toBe(8);
	});

	test('every minute of the day is sent as its HH:mm and parsed back to the same time', () => {
		for (let hour = 0; hour < 24; hour += 1) {
			for (let minute = 0; minute < 60; minute += 1) {
				const value = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
				expect(toTimeValue(new Date(Date.UTC(2000, 0, 1, hour, minute)))).toBe(value);
				const parsed = parseTime(value);
				expect([parsed?.getUTCHours(), parsed?.getUTCMinutes()]).toEqual([hour, minute]);
				expect(toTimeValue(parsed!)).toBe(value);
			}
		}
	});

	test('an initialTime is shown, opened and sent as the same wall-clock time', async () => {
		const action = renderPicker('09:30');

		expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('9:30 AM');
		fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
		const picked = screen.UNSAFE_getByType(DateTimePicker).props;
		expect(picked.timeZoneName).toBe('UTC');
		expect([picked.value.getUTCHours(), picked.value.getUTCMinutes()]).toEqual([9, 30]);
		await confirm();

		expect(action).toHaveBeenCalledWith({ value: '09:30' });
	});

	test('a time picked on the wheel is sent as the time the wheel showed', async () => {
		const action = renderPicker('09:30');
		fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
		const wheel = new Date(Date.UTC(2024, 2, 10, 14, 5));

		await act(async () => {
			fireEvent(screen.getByTestId('uikit-time-picker-when-native'), 'onValueChange', {}, wheel);
		});
		await confirm();

		expect(action).toHaveBeenCalledWith({ value: '14:05' });
		expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('2:05 PM');
	});

	test('an empty field opens on the local wall-clock time of now', async () => {
		jest.useFakeTimers({ now: new Date(Date.UTC(2024, 2, 10, 3, 0)), doNotFake: ['nextTick', 'setImmediate'] });
		const action = renderPicker();

		fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
		await confirm();

		expect(action).toHaveBeenCalledWith({ value: '08:30' });
	});
});
