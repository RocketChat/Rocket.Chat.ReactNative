import { Appearance } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import ThemeView from '../ThemeView';
import ThemeContextProvider from '~/containers/ThemeContextProvider';
import type { IThemePreference } from '~/definitions/ITheme';
import { THEME_PREFERENCES_KEY } from '~/lib/constants/keys';
import { initialTheme, saveThemePreference } from '~/lib/methods/helpers/theme';
import UserPreferences from '~/lib/methods/userPreferences';

const renderThemeView = (preferences: IThemePreference) =>
	render(
		<ThemeContextProvider theme='light' themePreferences={preferences}>
			<ThemeView />
		</ThemeContextProvider>
	);

beforeEach(() => {
	jest.mocked(useNavigation).mockReturnValue({ setOptions: jest.fn() } as ReturnType<typeof useNavigation>);
	jest.spyOn(UserPreferences, 'setMap').mockImplementation(() => {});
});

afterEach(() => {
	jest.restoreAllMocks();
});

test('preserves Automatic and the legacy Black selection when choosing a light palette', () => {
	const preferences = { currentTheme: 'automatic', darkLevel: 'black', lightThemeId: 'light', darkThemeId: 'black' } as const;
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue(preferences);
	renderThemeView(preferences);
	expect(screen.getByRole('radio', { name: 'Dark Black Selected' })).toBeOnTheScreen();
	fireEvent.press(screen.getByTestId('theme-view-palette-ocean-light'));
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, { ...preferences, lightThemeId: 'ocean-light' });
});

test('applies a dark palette and switches Light to Dark in one write', () => {
	const preferences = { currentTheme: 'light', darkLevel: 'dark', lightThemeId: 'iris-light', darkThemeId: 'dark' } as const;
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue(preferences);
	renderThemeView(preferences);
	fireEvent.press(screen.getByTestId('theme-view-palette-grove-dark'));
	expect(UserPreferences.setMap).toHaveBeenCalledTimes(1);
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, {
		...preferences,
		currentTheme: 'dark',
		darkThemeId: 'grove-dark'
	});
});

test('applies a light palette and keeps the saved dark choice', () => {
	const preferences = { currentTheme: 'dark', darkLevel: 'dark', lightThemeId: 'iris-light', darkThemeId: 'grove-dark' } as const;
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue(preferences);
	renderThemeView(preferences);
	fireEvent.press(screen.getByTestId('theme-view-palette-ocean-light'));
	expect(UserPreferences.setMap).toHaveBeenCalledTimes(1);
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, {
		...preferences,
		currentTheme: 'light',
		lightThemeId: 'ocean-light'
	});
});

test('pressing the already selected opposite palette toggles fixed modes before a render', () => {
	const preferences = {
		currentTheme: 'light',
		darkLevel: 'dark',
		lightThemeId: 'iris-light',
		darkThemeId: 'grove-dark'
	} as const;
	let stored: object = preferences;
	jest.spyOn(UserPreferences, 'getMap').mockImplementation(() => stored);
	jest.mocked(UserPreferences.setMap).mockImplementation((_, next) => {
		stored = next;
	});
	renderThemeView(preferences);
	fireEvent.press(screen.getByTestId('theme-view-palette-grove-dark'));
	expect(stored).toEqual({ ...preferences, currentTheme: 'dark' });
	fireEvent.press(screen.getByTestId('theme-view-palette-iris-light'));
	expect(stored).toEqual(preferences);
	expect(UserPreferences.setMap).toHaveBeenCalledTimes(2);
});

test('a palette press honors a pending change to Automatic', () => {
	const preferences = { currentTheme: 'light', darkLevel: 'dark', lightThemeId: 'iris-light', darkThemeId: 'dark' } as const;
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue({ ...preferences, currentTheme: 'automatic' });
	renderThemeView(preferences);
	fireEvent.press(screen.getByTestId('theme-view-palette-black'));
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, {
		...preferences,
		currentTheme: 'automatic',
		darkLevel: 'black',
		darkThemeId: 'black'
	});
});

test('switches modes without resetting either palette', () => {
	const preferences = {
		currentTheme: 'light',
		darkLevel: 'dark',
		lightThemeId: 'iris-light',
		darkThemeId: 'grove-dark'
	} as const;
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue(preferences);
	renderThemeView(preferences);
	expect(screen.getByRole('radio', { name: 'Light Iris Selected' })).toBeOnTheScreen();
	expect(screen.getByRole('radio', { name: 'Dark Grove Selected' })).toBeOnTheScreen();
	fireEvent.press(screen.getByTestId('theme-view-dark'));
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, { ...preferences, currentTheme: 'dark' });
});

test('keeps both choices when two presses arrive before a render', () => {
	const preferences = { currentTheme: 'automatic', darkLevel: 'black', lightThemeId: 'light', darkThemeId: 'black' } as const;
	let stored: object = preferences;
	jest.spyOn(UserPreferences, 'getMap').mockImplementation(() => stored);
	jest.mocked(UserPreferences.setMap).mockImplementation((_, next) => {
		stored = next;
	});
	renderThemeView(preferences);
	fireEvent.press(screen.getByTestId('theme-view-palette-ocean-light'));
	fireEvent.press(screen.getByTestId('theme-view-palette-iris-dark'));
	expect(stored).toEqual({ ...preferences, lightThemeId: 'ocean-light', darkThemeId: 'iris-dark' });
	fireEvent.press(screen.getByTestId('theme-view-palette-light'));
	expect(stored).toEqual({ ...preferences, darkThemeId: 'iris-dark' });
});

test.each([
	['theme-view-dark', 'dark', 'light'],
	['theme-view-palette-ocean-light', 'light', 'ocean-light']
])('honors the first press on %s after system appearance changes', (id, currentTheme, lightThemeId) => {
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue(null);
	const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
	renderThemeView({ currentTheme: 'light', darkLevel: 'black', lightThemeId: 'light', darkThemeId: 'black' });
	scheme.mockReturnValue('dark');
	fireEvent.press(screen.getByTestId(id));
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, {
		currentTheme,
		darkLevel: 'black',
		lightThemeId,
		darkThemeId: 'black'
	});
});

test('explicitly choosing the displayed default keeps Light after a dark restart', () => {
	let stored: object | null = null;
	jest.spyOn(UserPreferences, 'getMap').mockImplementation(() => stored);
	jest.mocked(UserPreferences.setMap).mockImplementation((_, next) => {
		stored = next;
	});
	const scheme = jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('light');
	const view = renderThemeView(initialTheme());
	fireEvent.press(screen.getByTestId('theme-view-light'));
	view.unmount();
	scheme.mockReturnValue('dark');
	expect(initialTheme().currentTheme).toBe('light');
});

test('a mode request without a displayed fallback persists the first matching system mode', () => {
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue(null);
	jest.spyOn(Appearance, 'getColorScheme').mockReturnValue('dark');
	saveThemePreference('currentTheme', 'dark');
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, expect.objectContaining({ currentTheme: 'dark' }));
});

test.each([
	['light', ['ocean-light']],
	['dark', ['iris-dark']],
	['automatic', ['ocean-light', 'iris-dark']]
] as const)('shows the saved conversation previews for %s', (currentTheme, expected) => {
	renderThemeView({ currentTheme, lightThemeId: 'ocean-light', darkThemeId: 'iris-dark', darkLevel: 'dark' });
	expect(screen.getAllByTestId(/^theme-view-preview-/)).toHaveLength(expected.length);
	for (const id of expected) {
		expect(screen.getByTestId(`theme-view-preview-${id}`)).toBeOnTheScreen();
	}
});

test.each(['light', 'dark', 'automatic'] as const)('a family card sets both palettes without changing %s mode', currentTheme => {
	const preferences = { currentTheme, lightThemeId: 'ocean-light', darkThemeId: 'black', darkLevel: 'black' } as const;
	jest.spyOn(UserPreferences, 'getMap').mockReturnValue(preferences);
	renderThemeView(preferences);
	fireEvent.press(screen.getByTestId('theme-view-family-iris'));
	expect(UserPreferences.setMap).toHaveBeenCalledTimes(1);
	expect(UserPreferences.setMap).toHaveBeenCalledWith(THEME_PREFERENCES_KEY, {
		...preferences,
		lightThemeId: 'iris-light',
		darkThemeId: 'iris-dark'
	});
});
