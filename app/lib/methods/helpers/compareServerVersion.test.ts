import { compareServerVersion } from './compareServerVersion';

describe('compareServerVersion', () => {
	it('returns false when currentServerVersion is null, undefined, or empty', () => {
		expect(compareServerVersion(null, 'lowerThan', '7.0.0')).toBe(false);
		expect(compareServerVersion(undefined, 'greaterThan', '7.0.0')).toBe(false);
		expect(compareServerVersion('', 'lowerThanOrEqualTo', '7.0.0')).toBe(false);
	});

	it('returns false without throwing when version strings cannot be coerced to SemVer', () => {
		expect(compareServerVersion('invalid-version', 'lowerThan', '7.0.0')).toBe(false);
		expect(compareServerVersion('7.0.0', 'greaterThan', 'not-a-version')).toBe(false);
	});

	it('compares valid semantic versions accurately across all methods', () => {
		expect(compareServerVersion('6.9.0', 'lowerThan', '7.0.0')).toBe(true);
		expect(compareServerVersion('7.0.0', 'lowerThan', '7.0.0')).toBe(false);

		expect(compareServerVersion('7.0.0', 'lowerThanOrEqualTo', '7.0.0')).toBe(true);
		expect(compareServerVersion('7.1.0', 'lowerThanOrEqualTo', '7.0.0')).toBe(false);

		expect(compareServerVersion('7.1.0', 'greaterThan', '7.0.0')).toBe(true);
		expect(compareServerVersion('7.0.0', 'greaterThan', '7.0.0')).toBe(false);

		expect(compareServerVersion('7.0.0', 'greaterThanOrEqualTo', '7.0.0')).toBe(true);
		expect(compareServerVersion('6.8.0', 'greaterThanOrEqualTo', '7.0.0')).toBe(false);
	});

	it('handles partial and pre-release version strings via semver coercion', () => {
		expect(compareServerVersion('7.0', 'greaterThanOrEqualTo', '7.0.0')).toBe(true);
		expect(compareServerVersion('7.1.0-rc.1', 'greaterThan', '7.0.0')).toBe(true);
		expect(compareServerVersion('7.0.0', 'greaterThan', '7.0.0-rc.1')).toBe(false);
	});
});
