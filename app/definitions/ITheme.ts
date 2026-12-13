import type { darkThemes, lightThemes } from '../lib/constants/colors';

export type TThemeMode = 'automatic' | 'light' | 'dark';

export type TDarkLevel = 'black' | 'dark';

export interface IThemePreference {
	currentTheme: TThemeMode;
	darkLevel: TDarkLevel;
	lightThemeId?: (typeof lightThemes)[number]['id'];
	darkThemeId?: (typeof darkThemes)[number]['id'];
}
