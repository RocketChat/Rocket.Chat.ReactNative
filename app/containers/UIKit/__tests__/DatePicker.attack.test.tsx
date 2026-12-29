import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import { DatePicker } from '../DatePicker';
import { type IElement } from '../interfaces';

jest.mock('@react-native-community/datetimepicker', () => {
	const { View } = require('react-native');
	const MockPicker = (props: any) => <View testID='mock-picker' {...props} />;
	return { __esModule: true, default: MockPicker };
});

const expected = (y: number, m: number, d: number) => new Date(y, m, d).toLocaleDateString('en-US');

const mk = (initialDate?: string): IElement => ({ type: 'datepicker', actionId: 'due', initialDate });

const renderPicker = (value?: string, initialDate?: string, action = jest.fn().mockResolvedValue(true)) => {
	const utils = render(
		<DatePicker
			element={mk(initialDate)}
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
	fireEvent.press(screen.getByText(/\d+\/\d+\/\d+/));
	const picker = screen.getByTestId('mock-picker');
	act(() => picker.props.onChange({ nativeEvent: { timestamp: date.getTime() } }, date));
};

const boundaries: [string, number, number, number][] = [
	['leap day', 2028, 1, 29],
	['year end', 2026, 11, 31],
	['year start', 2027, 0, 1],
	['epoch', 1970, 0, 1],
	['max year', 9999, 11, 31],
	['dst santiago 2026 start', 2026, 8, 6],
	['dst santiago 2026 end', 2026, 3, 5],
	['dst havana 2026 start', 2026, 2, 8],
	['dst sao paulo 2018 start', 2018, 10, 4],
	['dst sao paulo 2018 mid', 2018, 10, 3],
	['us dst', 2026, 2, 8]
];

describe('DatePicker attack: initial value', () => {
	test.each(boundaries)('value %s', (_n, y, m, d) => {
		const s = `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
		renderPicker(s, '2000-06-15');
		expect(screen.getByText(expected(y, m, d))).toBeTruthy();
	});

	test.each(boundaries)('initialDate %s', (_n, y, m, d) => {
		const s = `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
		renderPicker(undefined, s);
		expect(screen.getByText(expected(y, m, d))).toBeTruthy();
	});

	test.each(boundaries)('round trip %s', (_n, y, m, d) => {
		const { action, unmount } = renderPicker(undefined, '2000-06-15');
		pick(new Date(y, m, d));
		const stored = action.mock.calls[0][0].value;
		expect(stored).toBe(`${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
		unmount();
		renderPicker(stored, '2000-06-15');
		expect(screen.getByText(expected(y, m, d))).toBeTruthy();
	});

	test.each(boundaries)('round trip with a pick late in the day %s', (_n, y, m, d) => {
		const { action, unmount } = renderPicker(undefined, '2000-06-15');
		pick(new Date(y, m, d, 23, 59, 59));
		const stored = action.mock.calls[0][0].value;
		unmount();
		renderPicker(stored);
		expect(screen.getByText(expected(y, m, d))).toBeTruthy();
	});

	test('picked date shown in same instance', () => {
		renderPicker(undefined, '2026-01-10');
		pick(new Date(2028, 1, 29));
		expect(screen.getByText(expected(2028, 1, 29))).toBeTruthy();
	});

	test('value takes precedence over initialDate on leap day', () => {
		renderPicker('2028-02-29', '2028-03-01');
		expect(screen.getByText(expected(2028, 1, 29))).toBeTruthy();
	});
});
