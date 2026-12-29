import dayjs from '.';

describe('dayjs', () => {
	afterEach(() => {
		dayjs.locale('en');
	});

	it('formats the ordinal day token (Do)', () => {
		const date = dayjs('2026-12-23T10:09:17');
		expect(date.format('MMM Do YYYY, h:mm:ss a')).toBe('Dec 23rd 2026, 10:09:17 am');
		expect(dayjs('2026-12-01T10:00:00').format('Do')).toBe('1st');
		expect(dayjs('2026-12-02T10:00:00').format('Do')).toBe('2nd');
		expect(dayjs('2026-12-11T10:00:00').format('Do')).toBe('11th');
	});

	it('uses the locale ordinal for the Do token', () => {
		dayjs.locale('de');
		expect(dayjs('2026-12-23T10:00:00').format('Do')).toBe('23.');
	});
});
