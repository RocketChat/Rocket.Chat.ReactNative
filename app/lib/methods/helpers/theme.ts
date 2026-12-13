import { useLayoutEffect, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { NavigationBar } from '@zoontek/react-native-navigation-bar';

import { type IThemePreference } from '~/definitions/ITheme';
import { darkThemes, isLightTheme, lightThemes, themes } from '~/lib/constants/colors';
import { THEME_PREFERENCES_KEY } from '~/lib/constants/keys';
import UserPreferences, { initializeStorage } from '../userPreferences';
import { type TSupportedThemes } from '~/theme';
import { isAndroid } from './deviceInfo';

export const initialTheme = (): Required<IThemePreference> => {
	const saved = UserPreferences.getMap(THEME_PREFERENCES_KEY) as Partial<IThemePreference> | null;
	const mode = saved?.currentTheme;
	const darkLevel = saved?.darkLevel === 'dark' ? 'dark' : 'black';
	return {
		currentTheme: mode === 'automatic' || mode === 'light' || mode === 'dark' ? mode : (Appearance.getColorScheme() ?? 'light'),
		darkLevel,
		lightThemeId: lightThemes.find(({ id }) => id === saved?.lightThemeId)?.id ?? 'light',
		darkThemeId: darkThemes.find(({ id }) => id === saved?.darkThemeId)?.id ?? darkLevel
	};
};

export const getTheme = (preferences: IThemePreference, scheme = Appearance.getColorScheme()): TSupportedThemes => {
	const { currentTheme, darkLevel, lightThemeId, darkThemeId } = preferences;
	const appearance = currentTheme === 'automatic' ? scheme : currentTheme;
	return appearance === 'dark' ? (darkThemeId ?? darkLevel) : (lightThemeId ?? 'light');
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
		if (!isAndroid) {
			Appearance.setColorScheme(currentTheme === 'automatic' ? 'unspecified' : currentTheme);
		}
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
