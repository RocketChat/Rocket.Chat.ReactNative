import { type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatLongDate } from '~/lib/dayjs';
import { GlassSurface, hasLiquidGlass } from '~/containers/GlassSurface';
import sharedStyles from '~/views/Styles';
import { useTheme } from '~/theme';
import { separatorStyles } from './styles';

const styles = StyleSheet.create({
	container: {
		gap: 12
	},
	text: {
		fontSize: 14,
		...sharedStyles.textBold
	},
	unread: {
		fontSize: 14,
		...sharedStyles.textMedium
	},
	label: {
		paddingHorizontal: 8,
		paddingVertical: 2,
		borderRadius: 16
	}
});

export const DateSeparatorLabel = ({ ts, unread }: { ts: Date | string; unread?: boolean }): ReactElement => {
	const { colors } = useTheme();
	const label = (
		<Text style={[unread ? styles.unread : styles.text, { color: unread ? colors.fontDanger : colors.buttonFontSecondary }]}>
			{formatLongDate(ts)}
		</Text>
	);

	if (unread && !hasLiquidGlass) {
		return label;
	}

	return (
		<GlassSurface shape='date'>
			<View style={[styles.label, !hasLiquidGlass && { backgroundColor: colors.buttonBackgroundSecondaryDefault }]}>{label}</View>
		</GlassSurface>
	);
};

const DateSeparator = ({ ts }: { ts: Date | string }): ReactElement => {
	const { colors } = useTheme();
	const lineStyle = { backgroundColor: colors.strokeExtraLight };

	return (
		<View style={[separatorStyles.container, styles.container]}>
			<View style={[separatorStyles.line, lineStyle]} />
			<DateSeparatorLabel ts={ts} />
			<View style={[separatorStyles.line, lineStyle]} />
		</View>
	);
};

export default DateSeparator;
