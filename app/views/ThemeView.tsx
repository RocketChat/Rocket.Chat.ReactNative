import { Fragment, useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import * as List from '../containers/List';
import SafeAreaView from '../containers/SafeAreaView';
import type { IThemePreference, TThemeMode } from '../definitions/ITheme';
import I18n from '../i18n';
import { colors, darkThemes, lightThemes } from '../lib/constants/colors';
import { THEME_PREFERENCES_KEY } from '../lib/constants/keys';
import { supportSystemTheme } from '../lib/methods/helpers/deviceInfo';
import { events, logEvent } from '../lib/methods/helpers/log';
import UserPreferences from '../lib/methods/userPreferences';
import { type TSupportedThemes, useTheme } from '../theme';

const modes = [
	{ label: 'Automatic', value: 'automatic' },
	{ label: 'Light', value: 'light' },
	{ label: 'Dark', value: 'dark' }
] as const;

const supportedModes = modes.filter(mode => mode.value !== 'automatic' || supportSystemTheme());

const useThemeSettings = () => {
	const { themePreferences } = useTheme();
	const { setOptions } = useNavigation();

	useLayoutEffect(() => {
		setOptions({ title: I18n.t('Theme') });
	}, [setOptions]);

	const save = (changes: Partial<IThemePreference>) => {
		UserPreferences.setMap(THEME_PREFERENCES_KEY, { ...themePreferences, ...changes });
	};

	const selectMode = (currentTheme: TThemeMode) => {
		if (currentTheme !== themePreferences?.currentTheme) {
			logEvent(events.THEME_SET_THEME_GROUP, { theme_group: currentTheme });
			save({ currentTheme });
		}
	};

	const selectDarkTheme = (darkThemeId: (typeof darkThemes)[number]['id']) => {
		if (darkThemeId === 'dark' || darkThemeId === 'black') {
			logEvent(events.THEME_SET_DARK_LEVEL, { dark_level: darkThemeId });
			save({ darkThemeId, darkLevel: darkThemeId });
		} else {
			save({ darkThemeId });
		}
	};

	return {
		mode: themePreferences?.currentTheme,
		lightTheme: themePreferences?.lightThemeId ?? 'light',
		darkTheme: themePreferences?.darkThemeId ?? themePreferences?.darkLevel ?? 'black',
		selectMode,
		selectLightTheme: (lightThemeId: (typeof lightThemes)[number]['id']) => save({ lightThemeId }),
		selectDarkTheme
	};
};

const styles = StyleSheet.create({
	preview: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-evenly',
		width: 56,
		height: 28,
		borderRadius: 8,
		borderWidth: 1
	},
	swatch: { width: 12, height: 12, borderRadius: 6 }
});

const ThemePreview = ({ id }: { id: TSupportedThemes }) => {
	const palette = colors[id];
	return (
		<View style={[styles.preview, { backgroundColor: palette.surfaceRoom, borderColor: palette.strokeLight }]}>
			<View style={[styles.swatch, { backgroundColor: palette.buttonBackgroundPrimaryDefault }]} />
			<View style={[styles.swatch, { backgroundColor: palette.fontDefault }]} />
			<View style={[styles.swatch, { backgroundColor: palette.fontSecondaryInfo }]} />
		</View>
	);
};

interface IPaletteSection<Theme extends TSupportedThemes> {
	title: string;
	themes: ReadonlyArray<{ id: Theme; name: string }>;
	selected: Theme;
	onSelect: (id: Theme) => void;
}

const PaletteSection = <Theme extends TSupportedThemes>({ title, themes, selected, onSelect }: IPaletteSection<Theme>) => (
	<List.Section title={title}>
		<List.Separator />
		{themes.map(({ id, name }) => {
			const label = id === 'black' ? I18n.t(name) : name;
			const isSelected = selected === id;
			const state = I18n.t(isSelected ? 'Selected' : 'Unselected');
			return (
				<Fragment key={id}>
					<List.Radio
						isSelected={isSelected}
						title={label}
						translateTitle={false}
						accessibilityLabel={`${I18n.t(title)} ${label} ${state}`}
						left={() => <ThemePreview id={id} />}
						value={id}
						onPress={() => !isSelected && onSelect(id)}
						testID={`theme-view-palette-${id}`}
					/>
					<List.Separator />
				</Fragment>
			);
		})}
	</List.Section>
);

const ThemeView = () => {
	const { mode, lightTheme, darkTheme, selectMode, selectLightTheme, selectDarkTheme } = useThemeSettings();

	return (
		<SafeAreaView testID='theme-view'>
			<List.Container>
				<List.Section title='Theme'>
					<List.Separator />
					{supportedModes.map(({ label, value }) => (
						<Fragment key={value}>
							<List.Radio
								isSelected={mode === value}
								title={label}
								value={value}
								onPress={() => selectMode(value)}
								testID={`theme-view-${value}`}
							/>
							<List.Separator />
						</Fragment>
					))}
				</List.Section>
				<PaletteSection title='Light' themes={lightThemes} selected={lightTheme} onSelect={selectLightTheme} />
				<PaletteSection title='Dark' themes={darkThemes} selected={darkTheme} onSelect={selectDarkTheme} />
			</List.Container>
		</SafeAreaView>
	);
};

export default ThemeView;
