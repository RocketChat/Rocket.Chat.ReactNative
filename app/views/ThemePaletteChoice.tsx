import { mix } from 'color2k';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { CustomIcon } from '~/containers/CustomIcon';
import I18n from '~/i18n';
import { colors, isLightTheme } from '~/lib/constants/colors';
import { type TSupportedThemes, useTheme } from '~/theme';

interface IThemePaletteChoice {
	id: TSupportedThemes;
	label: string;
	selected: boolean;
	onPress: () => void;
}

const styles = StyleSheet.create({
	choice: {
		width: 66,
		height: 66,
		borderRadius: 33,
		borderWidth: 3,
		alignItems: 'center',
		justifyContent: 'center'
	},
	pressed: { transform: [{ scale: 0.94 }] },
	badge: {
		position: 'absolute',
		bottom: -2,
		right: -2,
		minWidth: 20,
		minHeight: 20,
		borderRadius: 16,
		borderWidth: 1,
		alignItems: 'center',
		justifyContent: 'center'
	}
});

const PaletteOrb = memo(({ id }: { id: TSupportedThemes }) => {
	const light = isLightTheme(id);
	const palette = colors[id];
	const base = mix(palette.surfaceRoom, light ? '#FFFFFF' : '#09090B', 0.2);
	const accent = id === 'black' ? palette.surfaceSelected : palette.buttonBackgroundPrimaryDefault;
	const action = id === 'black' ? palette.surfaceLight : palette.buttonBackgroundPrimaryPress;
	return (
		<Svg width={56} height={56} viewBox='0 0 56 56' accessibilityElementsHidden>
			<Defs>
				<RadialGradient id={`accent-${id}`} cx={light ? '72%' : '28%'} cy={light ? '22%' : '78%'} r='62%'>
					<Stop offset='0%' stopColor={accent} />
					<Stop offset='48%' stopColor={accent} stopOpacity={light ? 0.72 : 0.62} />
					<Stop offset='100%' stopColor={accent} stopOpacity={0} />
				</RadialGradient>
				<RadialGradient id={`action-${id}`} cx={light ? '18%' : '82%'} cy={light ? '82%' : '18%'} r='64%'>
					<Stop offset='0%' stopColor={action} stopOpacity={0.45} />
					<Stop offset='100%' stopColor={action} stopOpacity={0} />
				</RadialGradient>
			</Defs>
			<Circle cx={28} cy={28} r={28} fill={base} />
			<Circle cx={28} cy={28} r={28} fill={`url(#action-${id})`} />
			<Circle cx={28} cy={28} r={28} fill={`url(#accent-${id})`} />
			<Circle cx={28} cy={28} r={27.5} fill='none' stroke={palette.fontDefault} strokeOpacity={0.16} />
		</Svg>
	);
});

const ThemePaletteChoice = ({ id, label, selected, onPress }: IThemePaletteChoice) => {
	const { colors: active } = useTheme();
	const light = isLightTheme(id);
	const appearance = I18n.t(light ? 'Light' : 'Dark');
	const state = I18n.t(selected ? 'Selected' : 'Unselected');
	const borderColor = selected ? active.strokeHighlight : 'transparent';

	return (
		<Pressable
			testID={`theme-view-palette-${id}`}
			accessibilityRole='radio'
			accessibilityState={{ checked: selected }}
			accessibilityLabel={`${appearance} ${label} ${state}`}
			style={({ pressed }) => [styles.choice, { borderColor }, pressed && styles.pressed]}
			onPress={onPress}>
			<PaletteOrb id={id} />
			{selected ? (
				<View style={[styles.badge, { borderColor: active.strokeLight, backgroundColor: active.surfaceLight }]}>
					<CustomIcon name={light ? 'sun' : 'moon'} size={12} color={active.strokeHighlight} />
				</View>
			) : null}
		</Pressable>
	);
};

export default ThemePaletteChoice;
