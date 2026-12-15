import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { TThemeMode } from '~/definitions/ITheme';
import I18n from '~/i18n';
import { colors } from '~/lib/constants/colors';
import { supportSystemTheme } from '~/lib/methods/helpers/deviceInfo';
import { type TSupportedThemes, useTheme } from '~/theme';
import sharedStyles from './Styles';

const modes = [
	{ label: 'Automatic', value: 'automatic' },
	{ label: 'Light', value: 'light' },
	{ label: 'Dark', value: 'dark' }
] as const;

const supportedModes = modes.filter(mode => mode.value !== 'automatic' || supportSystemTheme());

const styles = StyleSheet.create({
	group: { flexDirection: 'row', gap: 12 },
	card: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 4, borderRadius: 22, borderWidth: 1 },
	checked: { borderWidth: 2, paddingVertical: 10, paddingHorizontal: 3 },
	pressed: { transform: [{ scale: 0.97 }] },
	label: { fontSize: 15, textAlign: 'center' },
	phone: { width: 56, height: 96, padding: 3, borderWidth: 1.5, borderRadius: 16, alignItems: 'center' },
	screen: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', borderRadius: 11, overflow: 'hidden' },
	home: { position: 'absolute', bottom: 6, width: 16, height: 4, borderRadius: 2 },
	pane: { flex: 1 },
	header: { height: 18, flexDirection: 'row', alignItems: 'center', paddingTop: 4, gap: 3, paddingHorizontal: 4 },
	dot: { width: 6, height: 6, borderRadius: 3 },
	title: { flex: 1, height: 4, borderRadius: 2 },
	messages: { flex: 1, gap: 4, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 15 },
	line: { width: '72%', height: 6, borderRadius: 3 },
	short: { width: '46%' },
	reply: { marginTop: 'auto', alignSelf: 'flex-end', width: '78%', height: 12, borderRadius: 6 },
	time: { alignSelf: 'flex-end', width: '38%', height: 4, borderRadius: 2 }
});

const PhonePane = ({ theme }: { theme: TSupportedThemes }) => {
	const palette = colors[theme];
	return (
		<View style={[styles.pane, { backgroundColor: palette.surfaceRoom }]}>
			<View style={[styles.header, { backgroundColor: palette.surfaceLight }]}>
				<View style={[styles.dot, { backgroundColor: palette.buttonBackgroundPrimaryDefault }]} />
				<View style={[styles.title, { backgroundColor: palette.fontSecondaryInfo }]} />
			</View>
			<View style={styles.messages}>
				<View style={[styles.line, { backgroundColor: palette.strokeLight }]} />
				<View style={[styles.line, styles.short, { backgroundColor: palette.strokeLight }]} />
				<View style={[styles.reply, { backgroundColor: palette.buttonBackgroundPrimaryDefault }]} />
				<View style={[styles.time, { backgroundColor: palette.fontSecondaryInfo }]} />
			</View>
		</View>
	);
};

interface IThemeModePicker {
	mode: TThemeMode;
	lightTheme: TSupportedThemes;
	darkTheme: TSupportedThemes;
	onSelect: (mode: TThemeMode) => void;
}

const ThemeModePicker = ({ mode, lightTheme, darkTheme, onSelect }: IThemeModePicker) => {
	const { colors: active } = useTheme();

	return (
		<View style={styles.group} accessibilityRole='radiogroup'>
			{supportedModes.map(({ label, value }) => {
				const checked = mode === value;
				const frame = value === 'automatic' ? active : colors[value === 'light' ? lightTheme : darkTheme];
				return (
					<Pressable
						key={value}
						testID={`theme-view-${value}`}
						accessibilityRole='radio'
						accessibilityState={{ checked }}
						accessibilityLabel={`${I18n.t(label)} ${I18n.t(checked ? 'Selected' : 'Unselected')}`}
						onPress={() => onSelect(value)}
						style={({ pressed }) => [
							styles.card,
							{
								backgroundColor: checked ? active.surfaceSelected : active.surfaceLight,
								borderColor: checked ? active.strokeHighlight : active.strokeLight
							},
							checked && styles.checked,
							pressed && styles.pressed
						]}>
						<View style={[styles.phone, { backgroundColor: frame.surfaceTint, borderColor: frame.strokeLight }]}>
							<View style={styles.screen}>
								{value !== 'dark' && <PhonePane theme={lightTheme} />}
								{value !== 'light' && <PhonePane theme={darkTheme} />}
							</View>
							<View style={[styles.home, { backgroundColor: frame.fontSecondaryInfo }]} />
						</View>
						<Text
							style={[checked ? sharedStyles.textBold : sharedStyles.textMedium, styles.label, { color: active.fontDefault }]}>
							{I18n.t(label)}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
};

export default ThemeModePicker;
