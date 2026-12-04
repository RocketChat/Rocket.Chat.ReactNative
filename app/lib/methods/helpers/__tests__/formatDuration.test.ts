import { formatDuration } from '../formatDuration';

describe('formatDuration', () => {
	it.each([
		[0, '00:00'],
		[59, '00:59'],
		[61, '01:01'],
		[3599, '59:59'],
		[3600, '01:00:00'],
		[3661, '01:01:01'],
		[36000, '10:00:00']
	])('formats %i seconds as %s', (seconds, expected) => {
		expect(formatDuration(seconds)).toBe(expected);
	});

	it('shows zero when the clock moved backwards', () => {
		expect(formatDuration(-125)).toBe('00:00');
	});

	it('drops fractions of a second', () => {
		expect(formatDuration(61.7)).toBe('01:01');
	});

	it('shows zero for a non-finite value', () => {
		expect(formatDuration(NaN)).toBe('00:00');
	});
});
