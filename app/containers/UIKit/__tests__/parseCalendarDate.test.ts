import { parseCalendarDate } from '../DatePicker';

describe('parseCalendarDate', () => {
	test.each(['2026-13-01', '2026-00-10', '2026-01-00', '2026-02-30', '2023-02-29'])(
		'%s is not a calendar day, so it parses as new Date(input)',
		input => {
			expect(parseCalendarDate(input).getTime()).toEqual(new Date(input).getTime());
		}
	);

	test.each([' 2026-01-15', '2026-01-15\n', '', undefined])('%p parses as new Date(input)', input => {
		expect(parseCalendarDate(input).getTime()).toEqual(new Date(input as string).getTime());
	});

	test('a leap day in year 0000 keeps its day', () => {
		const date = parseCalendarDate('0000-02-29');
		expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([0, 1, 29]);
	});
});
