import { render, screen } from '@testing-library/react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import { DatePicker } from '../DatePicker';
import { type IElement } from '../interfaces';

const element: IElement = { type: 'datepicker', actionId: 'due', initialDate: '2026-01-10' };

const expected = (year: number, monthIndex: number, day: number) => new Date(year, monthIndex, day).toLocaleDateString('en-US');

const renderPicker = (value?: string) =>
	render(
		<DatePicker
			element={element}
			language='en-US'
			action={jest.fn().mockResolvedValue(true)}
			context={BlockContext.FORM}
			loading={false}
			value={value as string}
			error=''
		/>
	);

describe('UIKit DatePicker', () => {
	test('AC1: shows the stored value over initialDate', () => {
		renderPicker('2026-03-15');

		expect(screen.getByText(expected(2026, 2, 15))).toBeTruthy();
	});

	test('AC2: shows initialDate when there is no stored value', () => {
		renderPicker(undefined);

		expect(screen.getByText(expected(2026, 0, 10))).toBeTruthy();
	});

	test('AC3: a fresh instance mounted with the stored pick shows it, not initialDate', () => {
		const first = renderPicker(undefined);
		first.unmount();
		renderPicker('2026-03-15');

		expect(screen.getByText(expected(2026, 2, 15))).toBeTruthy();
		expect(screen.queryByText(expected(2026, 0, 10))).toBeNull();
	});

	test('Edge: an empty value falls back to initialDate', () => {
		renderPicker('');

		expect(screen.getByText(expected(2026, 0, 10))).toBeTruthy();
	});
});
