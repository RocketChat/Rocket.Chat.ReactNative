import { useLayoutEffect, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { NavigationBar } from '@zoontek/react-native-navigation-bar';

import { type IThemePreference, type TThemeMode } from '~/definitions/ITheme';
import { darkThemes, isLightTheme, lightThemes, themes } from '~/lib/constants/colors';
import { THEME_PREFERENCES_KEY } from '~/lib/constants/keys';
import UserPreferences, { initializeStorage } from '../userPreferences';
import { type TSupportedThemes } from '~/theme';
import { isAndroid } from './deviceInfo';

const readSavedTheme = () => UserPreferences.getMap(THEME_PREFERENCES_KEY) as Partial<IThemePreference> | null;

const isThemeMode = (mode: unknown): mode is TThemeMode => mode === 'automatic' || mode === 'light' || mode === 'dark';

let mountedThemeMode: TThemeMode | undefined;

const normalizeTheme = (saved: Partial<IThemePreference> | null, fallbackMode?: TThemeMode): IThemePreference => {
	const mode = saved?.currentTheme;
	const darkLevel = saved?.darkLevel === 'dark' ? 'dark' : 'black';
	return {
		currentTheme: isThemeMode(mode) ? mode : (fallbackMode ?? mountedThemeMode ?? Appearance.getColorScheme() ?? 'light'),
		darkLevel,
		lightThemeId: lightThemes.find(({ id }) => id === saved?.lightThemeId)?.id ?? 'light',
		darkThemeId: darkThemes.find(({ id }) => id === saved?.darkThemeId)?.id ?? darkLevel
	};
};

export const initialTheme = () => normalizeTheme(readSavedTheme());

export type ThemePreferenceKey = Exclude<keyof IThemePreference, 'darkLevel'>;

const persistTheme = (preferences: IThemePreference) => {
	const { darkThemeId } = preferences;
	if (darkThemeId === 'dark' || darkThemeId === 'black') {
		preferences.darkLevel = darkThemeId;
	}
	UserPreferences.setMap(THEME_PREFERENCES_KEY, preferences);
	return true;
};

export const saveThemePreference = <Key extends ThemePreferenceKey>(
	key: Key,
	value: IThemePreference[Key],
	{ fallbackMode, activatePalette }: { fallbackMode?: TThemeMode; activatePalette?: boolean } = {}
) => {
	const saved = readSavedTheme();
	const preferences = normalizeTheme(saved, fallbackMode);
	if (activatePalette && preferences.currentTheme !== 'automatic' && key !== 'currentTheme') {
		preferences.currentTheme = key === 'lightThemeId' ? 'light' : 'dark';
	}
	preferences[key] = value;
	if (saved?.currentTheme === preferences.currentTheme && saved[key] === value) {
		return false;
	}
	return persistTheme(preferences);
};

export const saveThemePair = (
	lightThemeId: IThemePreference['lightThemeId'],
	darkThemeId: IThemePreference['darkThemeId'],
	fallbackMode: TThemeMode
) => {
	const saved = readSavedTheme();
	if (isThemeMode(saved?.currentTheme) && saved?.lightThemeId === lightThemeId && saved.darkThemeId === darkThemeId) {
		return false;
	}
	return persistTheme({ ...normalizeTheme(saved, fallbackMode), lightThemeId, darkThemeId });
};

export const getTheme = (preferences: IThemePreference, scheme = Appearance.getColorScheme()): TSupportedThemes => {
	const { currentTheme, lightThemeId, darkThemeId } = preferences;
	const appearance = currentTheme === 'automatic' ? scheme : currentTheme;
	return appearance === 'dark' ? darkThemeId : lightThemeId;
};

export const useAppTheme = () => {
	const [themePreferences, setPreferences] = useState(initialTheme);
	const scheme = useColorScheme();
	const theme = getTheme(themePreferences, scheme);
	const { currentTheme } = themePreferences;

	useLayoutEffect(() => {
		const subscription = initializeStorage.addOnValueChangedListener(key => {
			if (key === THEME_PREFERENCES_KEY) {
				setPreferences(initialTheme());
			}
		});
		return () => subscription.remove();
	}, []);

	useLayoutEffect(() => {
		mountedThemeMode = currentTheme;
		if (!isAndroid) {
			Appearance.setColorScheme(currentTheme === 'automatic' ? 'unspecified' : currentTheme);
		}
		return () => {
			mountedThemeMode = undefined;
		};
	}, [currentTheme]);

	useLayoutEffect(() => {
		if (isAndroid) {
			try {
				NavigationBar.setBarStyle(isLightTheme(theme) ? 'dark-content' : 'light-content');
			} catch {}
		}
		SystemUI.setBackgroundColorAsync(themes[theme].surfaceHeader);
	}, [theme]);

	return { themePreferences, theme };
};
