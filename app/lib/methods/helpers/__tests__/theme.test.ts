import { act, renderHook } from '@testing-library/react-native';
import { Appearance } from 'react-native';

import { THEME_PREFERENCES_KEY } from '~/lib/constants/keys';
import UserPreferences, { initializeStorage } from '../../userPreferences';
import { initialTheme, getTheme, saveThemePair, saveThemePreference, useAppTheme } from '../theme';

jest.unmock('react-native/Libraries/Utilities/useColorScheme');
jest.mock('../../userPreferences', () => ({
	__esModule: true,
	default: { getMap: jest.fn(), setMap: jest.fn() },
	initializeStorage: { addOnValueChangedListener: jest.fn(() => ({ remove: jest.fn() })) }
}));
jest.mock('../deviceInfo', () => ({ isAndroid: false }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn() }));
jest.mock('@zoontek/react-native-navigation-bar', () => ({ NavigationBar: {} }));

const preferences = {
	currentTheme: 'automatic',
	darkLevel: 'black',
	lightThemeId: 'ocean-light',
	darkThemeId: 'iris-dark'
} as const;

afterEach(() => jest.restoreAllMocks());

test('a saved Automatic setting follows system changes immediately after launch', () => {
	jest.mocked(UserPreferences.getMap).mockReturnValue(preferences);
	const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
	jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => {});
	const changes = jest.spyOn(Appearance, 'addChangeListener').mockReturnValue({ remove: jest.fn() });
	const { result } = renderHook(useAppTheme);
	expect(result.current.theme).toBe('ocean-light');
	scheme.mockReturnValue('dark');
	act(() => changes.mock.calls[0][0]({ colorScheme: 'dark' }));
	expect(result.current.theme).toBe('iris-dark');
});

test('fixed modes select their own palette regardless of system appearance', () => {
	expect(getTheme({ ...preferences, currentTheme: 'light' })).toBe('ocean-light');
	expect(getTheme({ ...preferences, currentTheme: 'dark' })).toBe('iris-dark');
});

test.each(['dark', 'black'])('preserves the legacy %s level and rejects invalid stored palettes', darkLevel => {
	jest
		.mocked(UserPreferences.getMap)
		.mockReturnValue({ currentTheme: 'dark', darkLevel, darkThemeId: 'iris-light', lightThemeId: 'missing' });
	expect(getTheme(initialTheme())).toBe(darkLevel);
	expect(getTheme({ ...initialTheme(), currentTheme: 'light' })).toBe('light');
});

test('a stored selection updates the active palette and survives a relaunch', () => {
	jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => {});
	jest.mocked(UserPreferences.getMap).mockReturnValue({ currentTheme: 'light', darkLevel: 'dark' });
	const listener = jest.mocked(initializeStorage.addOnValueChangedListener);
	const { result, unmount } = renderHook(useAppTheme);
	expect(result.current.theme).toBe('light');
	jest.mocked(UserPreferences.getMap).mockReturnValue({ ...preferences, currentTheme: 'light' });
	const notify = listener.mock.calls.at(-1)![0];
	act(() => notify(THEME_PREFERENCES_KEY));
	expect(result.current.theme).toBe('ocean-light');
	unmount();
	expect(listener.mock.results.at(-1)?.value.remove).toHaveBeenCalled();
	const relaunched = renderHook(useAppTheme);
	expect(relaunched.result.current.theme).toBe('ocean-light');
	expect(relaunched.result.current.themePreferences.darkThemeId).toBe('iris-dark');
});

test('Appduct reads and preserves the mounted mode on the first palette write', () => {
	jest.mocked(UserPreferences.getMap).mockReturnValue(null);
	const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
	jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => {});
	const changes = jest.spyOn(Appearance, 'addChangeListener').mockReturnValue({ remove: jest.fn() });
	const { result, unmount } = renderHook(useAppTheme);
	scheme.mockReturnValue('dark');
	act(() => changes.mock.calls[0][0]({ colorScheme: 'dark' }));
	expect(result.current.theme).toBe('light');
	saveThemePreference('lightThemeId', 'ocean-light');
	expect(UserPreferences.setMap).toHaveBeenCalledWith(
		THEME_PREFERENCES_KEY,
		expect.objectContaining({ currentTheme: 'light', lightThemeId: 'ocean-light' })
	);
	expect(initialTheme().currentTheme).toBe('light');
	unmount();
	expect(initialTheme().currentTheme).toBe('dark');
});

test('an Appduct dark palette write leaves fixed Light active', () => {
	jest.mocked(UserPreferences.getMap).mockReturnValue({ ...preferences, currentTheme: 'light' });
	saveThemePreference('darkThemeId', 'grove-dark');
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, {
		...preferences,
		currentTheme: 'light',
		darkThemeId: 'grove-dark'
	});
});

test.each(['automatic', 'light', 'dark'] as const)(
	'saves a palette pair in one write and keeps the latest %s mode',
	currentTheme => {
		jest.mocked(UserPreferences.getMap).mockReturnValue({ ...preferences, currentTheme });
		jest.mocked(UserPreferences.setMap).mockClear();
		saveThemePair('grove-light', 'grove-dark', 'light');
		expect(UserPreferences.setMap).toHaveBeenCalledTimes(1);
		expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, {
			...preferences,
			currentTheme,
			lightThemeId: 'grove-light',
			darkThemeId: 'grove-dark'
		});
	}
);

test('the first paired selection preserves the displayed mode and updates the legacy dark level', () => {
	jest.mocked(UserPreferences.getMap).mockReturnValue(null);
	saveThemePair('light', 'dark', 'automatic');
	expect(UserPreferences.setMap).toHaveBeenLastCalledWith(THEME_PREFERENCES_KEY, {
		currentTheme: 'automatic',
		darkLevel: 'dark',
		lightThemeId: 'light',
		darkThemeId: 'dark'
	});
});

test('selecting the saved pair again skips the write', () => {
	jest.mocked(UserPreferences.getMap).mockReturnValue({ ...preferences, darkThemeId: 'ocean-dark' });
	jest.mocked(UserPreferences.setMap).mockClear();
	saveThemePair('ocean-light', 'ocean-dark', 'dark');
	expect(UserPreferences.setMap).not.toHaveBeenCalled();
});
