import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import { DatePicker } from '../DatePicker';
import { type IElement } from '../interfaces';

let mockIsAndroid = true;
let mockPickerProps: Record<string, any> | null = null;

jest.mock('~/lib/methods/helpers/deviceInfo', () => {
	const mockModule = { ...jest.requireActual('~/lib/methods/helpers/deviceInfo') };
	Object.defineProperty(mockModule, 'isAndroid', { get: () => mockIsAndroid });
	return mockModule;
});

jest.mock('@react-native-community/datetimepicker', () => {
	const { View } = require('react-native');
	return {
		__esModule: true,
		default: (props: Record<string, any>) => {
			mockPickerProps = props;
			return <View testID='mock-datetimepicker' />;
		}
	};
});

const INITIAL = '2026-03-10T12:00:00';
const PICKED = new Date(2026, 5, 15, 12);

const element = { type: 'datepicker', actionId: 'date', initialDate: INITIAL } as unknown as IElement;

const initialText = new Date(INITIAL).toLocaleDateString('en-US');
const pickedText = PICKED.toLocaleDateString('en-US');

// Simulates what the native library does when the user selects a date.
const pick = (date: Date) =>
	act(() => {
		const event = { nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } };
		if (mockPickerProps?.onValueChange) {
			mockPickerProps.onValueChange(event, date);
		} else {
			mockPickerProps?.onChange({ type: 'set', ...event }, date);
		}
	});

// Simulates what the native library does when the user dismisses without selecting.
const cancel = () =>
	act(() => {
		if (mockPickerProps?.onDismiss) {
			mockPickerProps.onDismiss();
		} else {
			const original: Date = mockPickerProps?.value;
			mockPickerProps?.onChange({ type: 'dismissed', nativeEvent: { timestamp: original.getTime(), utcOffset: 0 } }, original);
		}
	});

const renderPicker = () => {
	const action = jest.fn().mockResolvedValue(true);
	render(
		<DatePicker
			element={element}
			language='en-US'
			action={action}
			context={BlockContext.FORM}
			loading={false}
			value={INITIAL}
			error=''
		/>
	);
	return action;
};

const openPicker = () => fireEvent.press(screen.getByText(initialText));

describe('UIKit DatePicker', () => {
	beforeEach(() => {
		mockPickerProps = null;
		mockIsAndroid = true;
	});

	test('does not send the action when the Android dialog is cancelled', () => {
		const action = renderPicker();
		openPicker();

		cancel();

		expect(action).not.toHaveBeenCalled();
	});

	test('keeps the displayed date when the Android dialog is cancelled', () => {
		renderPicker();
		openPicker();

		cancel();

		expect(screen.getByText(initialText)).toBeTruthy();
	});

	test('closes the Android dialog when it is cancelled', () => {
		renderPicker();
		openPicker();
		expect(screen.getByTestId('mock-datetimepicker')).toBeTruthy();

		cancel();

		expect(screen.queryByTestId('mock-datetimepicker')).toBeNull();
	});

	test('reopens the Android dialog on the next tap after a cancel', () => {
		renderPicker();
		openPicker();
		cancel();

		openPicker();

		expect(screen.getByTestId('mock-datetimepicker')).toBeTruthy();
	});

	test('sends the picked day once as YYYY-MM-DD on Android', () => {
		const action = renderPicker();
		openPicker();

		pick(PICKED);

		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith({ value: '2026-06-15' });
	});

	test('shows the picked date and closes the dialog on Android', () => {
		renderPicker();
		openPicker();

		pick(PICKED);

		expect(screen.getByText(pickedText)).toBeTruthy();
		expect(screen.queryByTestId('mock-datetimepicker')).toBeNull();
	});

	test('sends only the picked date when a cancel precedes the pick on Android', () => {
		const action = renderPicker();
		openPicker();
		cancel();
		openPicker();

		pick(PICKED);

		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith({ value: '2026-06-15' });
		expect(screen.getByText(pickedText)).toBeTruthy();
	});

	test('sends the picked day once as YYYY-MM-DD on iOS and keeps the inline picker mounted', () => {
		mockIsAndroid = false;
		const action = renderPicker();
		openPicker();

		pick(PICKED);

		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith({ value: '2026-06-15' });
		expect(screen.getByText(pickedText)).toBeTruthy();
		expect(screen.getByTestId('mock-datetimepicker')).toBeTruthy();
	});
});
