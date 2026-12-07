import dayjs from '~/lib/dayjs';
import { normalizeStatusExpiresAt } from './normalizeStatusExpiresAt';

describe('normalizeStatusExpiresAt', () => {
	const isoString = '2026-06-11T10:00:00.000Z';
	const timestampMs = 1752300000000;

	it('returns undefined for undefined', () => {
		expect(normalizeStatusExpiresAt(undefined)).toBeUndefined();
	});

	it('returns undefined for invalid string', () => {
		expect(normalizeStatusExpiresAt('not-a-date')).toBeUndefined();
	});

	it('returns the same ISO string for a valid ISO string', () => {
		expect(normalizeStatusExpiresAt(isoString)).toBe(isoString);
	});

	it('converts EJSON date format {$date: ms} to ISO string', () => {
		expect(normalizeStatusExpiresAt({ $date: timestampMs })).toBe(dayjs(timestampMs).toISOString());
	});
});
