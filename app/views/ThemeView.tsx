import { useLayoutEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import ThemeConversationPreview from './ThemeConversationPreview';
import ThemeModePicker from './ThemeModePicker';
import ThemePaletteGrid from './ThemePaletteGrid';
import sharedStyles from './Styles';
import * as List from '../containers/List';
import SafeAreaView from '../containers/SafeAreaView';
import type { TThemeMode } from '../definitions/ITheme';
import I18n from '../i18n';
import type { darkThemes, lightThemes, themePairs } from '../lib/constants/colors';
import { events, logEvent } from '../lib/methods/helpers/log';
import { initialTheme, saveThemePair, saveThemePreference } from '../lib/methods/helpers/theme';
import { useTheme } from '../theme';

const useThemeSettings = () => {
	const { themePreferences, colors } = useTheme();
	const { setOptions } = useNavigation();

	useLayoutEffect(() => {
		setOptions({ title: I18n.t('Theme') });
	}, [setOptions]);

	const { currentTheme, lightThemeId, darkThemeId } = themePreferences ?? initialTheme();

	const selectMode = (mode: TThemeMode) => {
		if (saveThemePreference('currentTheme', mode)) {
			logEvent(events.THEME_SET_THEME_GROUP, { theme_group: mode });
		}
	};

	const paletteOptions = { fallbackMode: currentTheme, activatePalette: true };
	const selectDarkTheme = (id: (typeof darkThemes)[number]['id']) => {
		if (saveThemePreference('darkThemeId', id, paletteOptions) && (id === 'dark' || id === 'black')) {
			logEvent(events.THEME_SET_DARK_LEVEL, { dark_level: id });
		}
	};

	return {
		colors,
		selectPair: ({ light, dark }: (typeof themePairs)[number]) => saveThemePair(light, dark, currentTheme),
		mode: currentTheme,
		lightTheme: lightThemeId,
		darkTheme: darkThemeId,
		selectMode,
		selectLightTheme: (id: (typeof lightThemes)[number]['id']) => saveThemePreference('lightThemeId', id, paletteOptions),
		selectDarkTheme
	};
};

const styles = StyleSheet.create({
	content: { paddingHorizontal: 18, paddingVertical: 12, gap: 20, maxWidth: 680, alignSelf: 'center', width: '100%' },
	section: { gap: 10 },
	heading: { ...sharedStyles.textMedium, fontSize: 15, paddingHorizontal: 6 },
	previews: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }
});

const ThemeView = () => {
	const { colors, mode, lightTheme, darkTheme, selectMode, selectLightTheme, selectDarkTheme, selectPair } = useThemeSettings();
	const heading = [styles.heading, { color: colors.fontDefault }];

	return (
		<SafeAreaView testID='theme-view'>
			<List.Container>
				<View style={styles.content}>
					<View style={styles.section}>
						<Text accessibilityRole='header' style={heading}>
							{I18n.t('Color_scheme')}
						</Text>
						<ThemeModePicker mode={mode} lightTheme={lightTheme} darkTheme={darkTheme} onSelect={selectMode} />
					</View>
					<View style={styles.previews}>
						{mode !== 'dark' && <ThemeConversationPreview theme={lightTheme} compact={mode === 'automatic'} />}
						{mode !== 'light' && <ThemeConversationPreview theme={darkTheme} compact={mode === 'automatic'} />}
					</View>
					<View style={styles.section}>
						<Text accessibilityRole='header' style={heading}>
							{I18n.t('Themes')}
						</Text>
						<ThemePaletteGrid
							lightTheme={lightTheme}
							darkTheme={darkTheme}
							onLight={selectLightTheme}
							onDark={selectDarkTheme}
							onPair={selectPair}
						/>
					</View>
				</View>
			</List.Container>
		</SafeAreaView>
	);
};

export default ThemeView;
