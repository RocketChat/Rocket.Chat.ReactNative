import { act, renderHook } from '@testing-library/react-native';

import userPreferences, { useUserPreferences } from './userPreferences';

describe('UserPreferences', () => {
	beforeEach(() => userPreferences.clearAll());

	describe('string', () => {
		it('getString returns null for an empty string', () => {
			userPreferences.setString('k', '');
			expect(userPreferences.getString('k')).toBeNull();
		});
	});

	describe('bool', () => {
		it('getBool returns false for stored false', () => {
			userPreferences.setBool('k', false);
			expect(userPreferences.getBool('k')).toBe(false);
		});

		it('getBool parses JSON-string stored boolean', () => {
			userPreferences.setString('k', JSON.stringify(false));
			expect(userPreferences.getBool('k')).toBe(false);
			userPreferences.setString('k', JSON.stringify(true));
			expect(userPreferences.getBool('k')).toBe(true);
		});

		it('getBool returns null for non-boolean or invalid JSON strings', () => {
			for (const value of ['1', 'null', '{}', 'not-json']) {
				userPreferences.setString('k', value);
				expect(userPreferences.getBool('k')).toBeNull();
			}
		});
	});

	describe('number', () => {
		it('getNumber returns 0 for stored 0', () => {
			userPreferences.setNumber('k', 0);
			expect(userPreferences.getNumber('k')).toBe(0);
		});
	});

	describe('map', () => {
		it('getMap returns null when the stored string is not JSON', () => {
			userPreferences.setString('k', 'not-json');
			expect(userPreferences.getMap('k')).toBeNull();
		});
	});

	describe('useUserPreferences', () => {
		it('reads back a string written through the setter', () => {
			const { result } = renderHook(() => useUserPreferences('k', 'fallback'));

			act(() => result.current[1]('written'));

			expect(result.current[0]).toBe('written');
			expect(userPreferences.getString('k')).toBe('written');
		});

		it('round-trips a non-string value as JSON', () => {
			const { result } = renderHook(() => useUserPreferences<{ sort: string }>('k', { sort: 'alphabetical' }));

			act(() => result.current[1]({ sort: 'activity' }));

			expect(result.current[0]).toEqual({ sort: 'activity' });
			expect(userPreferences.getMap('k')).toEqual({ sort: 'activity' });
		});

		it('falls back to the default when the stored string is not valid JSON', () => {
			userPreferences.setString('k', 'not-json');
			const { result } = renderHook(() => useUserPreferences<{ sort: string }>('k', { sort: 'alphabetical' }));

			expect(result.current[0]).toEqual({ sort: 'alphabetical' });
		});

		it('clears the stored value when set to undefined', () => {
			userPreferences.setString('k', 'written');
			const { result } = renderHook(() => useUserPreferences('k', 'fallback'));

			act(() => result.current[1](undefined));

			expect(userPreferences.contains('k')).toBe(false);
			expect(result.current[0]).toBe('fallback');
		});
	});
});
