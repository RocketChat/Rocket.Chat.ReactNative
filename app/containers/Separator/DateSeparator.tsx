import { type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatLongDate } from '~/lib/dayjs';
import sharedStyles from '~/views/Styles';
import { useTheme } from '~/theme';

const styles = StyleSheet.create({
	text: {
		fontSize: 14,
		...sharedStyles.textBold
	},
	label: {
		flexShrink: 1,
		paddingHorizontal: 8,
		paddingVertical: 2,
		borderRadius: 16
	}
});

export const DateSeparatorLabel = ({ ts, transparent }: { ts: Date | string; transparent?: boolean }): ReactElement => {
	const { colors } = useTheme();

	return (
		<View style={[styles.label, !transparent && { backgroundColor: colors.buttonBackgroundSecondaryDefault }]}>
			<Text style={[styles.text, { color: colors.buttonFontSecondary }]}>{formatLongDate(ts)}</Text>
		</View>
	);
};
