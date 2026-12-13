import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { IThemePreference } from '~/definitions/ITheme';
import I18n from '~/i18n';
import { themePairs } from '~/lib/constants/colors';
import { useTheme } from '~/theme';
import sharedStyles from './Styles';
import ThemePaletteChoice from './ThemePaletteChoice';

type ThemePair = (typeof themePairs)[number];

interface IThemePaletteGrid {
	lightTheme: IThemePreference['lightThemeId'];
	darkTheme: IThemePreference['darkThemeId'];
	onLight: (id: IThemePreference['lightThemeId']) => void;
	onDark: (id: IThemePreference['darkThemeId']) => void;
	onPair: (pair: ThemePair) => void;
}

const styles = StyleSheet.create({
	grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
	card: { flexGrow: 1, flexBasis: '47%', minWidth: 148, borderRadius: 22, borderWidth: 1, paddingTop: 14 },
	target: { paddingTop: 12, paddingBottom: 14, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
	choices: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
	label: { ...sharedStyles.textMedium, fontSize: 17, paddingHorizontal: 12 }
});

const ThemePaletteGrid = ({ lightTheme, darkTheme, onLight, onDark, onPair }: IThemePaletteGrid) => {
	const { colors } = useTheme();
	const cardStyle = [styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.strokeLight }];
	const labelStyle = [styles.label, { color: colors.fontDefault }];
	const black = I18n.t('Black');

	return (
		<View style={styles.grid}>
			{themePairs.map(pair => (
				<Pressable
					key={pair.id}
					accessible={false}
					style={({ pressed }) => [cardStyle, pressed && { backgroundColor: colors.surfaceSelected }]}
					onPress={() => onPair(pair)}>
					<View style={styles.choices} pointerEvents='box-none'>
						<ThemePaletteChoice
							id={pair.light}
							label={pair.name}
							selected={pair.light === lightTheme}
							onPress={() => onLight(pair.light)}
						/>
						<ThemePaletteChoice
							id={pair.dark}
							label={pair.name}
							selected={pair.dark === darkTheme}
							onPress={() => onDark(pair.dark)}
						/>
					</View>
					<Pressable
						testID={`theme-view-family-${pair.id}`}
						accessibilityLabel={pair.name}
						accessibilityHint={I18n.t('Set_both_palettes')}
						accessibilityRole='button'
						accessibilityState={{ selected: pair.light === lightTheme && pair.dark === darkTheme }}
						style={({ pressed }) => [styles.target, pressed && { backgroundColor: colors.surfaceSelected }]}
						onPress={() => onPair(pair)}>
						<Text style={labelStyle}>{pair.name}</Text>
					</Pressable>
				</Pressable>
			))}
			<Pressable
				accessible={false}
				onPress={() => onDark('black')}
				style={({ pressed }) => [cardStyle, pressed && { backgroundColor: colors.surfaceSelected }]}>
				<View style={styles.choices}>
					<ThemePaletteChoice id='black' label={black} selected={darkTheme === 'black'} onPress={() => onDark('black')} />
				</View>
				<Text accessible={false} style={[styles.target, labelStyle]}>
					{black}
				</Text>
			</Pressable>
		</View>
	);
};

export default ThemePaletteGrid;
