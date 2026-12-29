/**
 * @jest-environment ./jest/timezoneEnvironment.js
 * @jest-environment-options {"timezone": "America/Sao_Paulo"}
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import { DatePicker } from '../DatePicker';
import { type IElement } from '../interfaces';

jest.mock('@react-native-community/datetimepicker', () => {
	const { View } = require('react-native');
	return {
		__esModule: true,
		default: ({ onChange }: { onChange: unknown }) => <View testID='date-picker' onChange={onChange} />
	};
});

const element: IElement = { type: 'datepicker', actionId: 'due', initialDate: '2026-01-10' };

const shown = (year: number, monthIndex: number, day: number) => new Date(year, monthIndex, day).toLocaleDateString('en-US');

const renderPicker = (value?: string, action = jest.fn().mockResolvedValue(true)) => {
	const utils = render(
		<DatePicker
			element={element}
			language='en-US'
			action={action}
			context={BlockContext.FORM}
			loading={false}
			value={value as string}
			error=''
		/>
	);
	return { ...utils, action };
};

const pick = (date: Date) => {
	fireEvent.press(screen.getByText(shown(2026, 0, 10)));
	act(() => screen.getByTestId('date-picker').props.onChange({ nativeEvent: { timestamp: date.getTime() } }, date));
};

describe('UIKit DatePicker west of UTC', () => {
	test('runs in a time zone behind UTC', () => {
		expect(new Date(2026, 0, 10).getTimezoneOffset()).toBeGreaterThan(0);
	});

	test('shows the initialDate day', () => {
		renderPicker();

		expect(screen.getByText(shown(2026, 0, 10))).toBeOnTheScreen();
	});

	test.each([
		['2028-02-29', 2028, 1, 29],
		['2026-12-31', 2026, 11, 31],
		['2027-01-01', 2027, 0, 1]
	])('shows the stored day %s', (value, year, monthIndex, day) => {
		renderPicker(value);

		expect(screen.getByText(shown(year, monthIndex, day))).toBeOnTheScreen();
	});

	test('a picked day survives a remount with the stored value', () => {
		const { action, unmount } = renderPicker();
		pick(new Date(2026, 2, 15));

		expect(screen.getByText(shown(2026, 2, 15))).toBeOnTheScreen();
		expect(action).toHaveBeenCalledWith({ value: '2026-03-15' });

		unmount();
		renderPicker('2026-03-15');

		expect(screen.getByText(shown(2026, 2, 15))).toBeOnTheScreen();
	});
});
