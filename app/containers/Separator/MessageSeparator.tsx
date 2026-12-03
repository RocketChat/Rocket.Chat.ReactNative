import { type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import I18n from '~/i18n';
import sharedStyles from '~/views/Styles';
import { useTheme } from '~/theme';
import DateSeparator, { DateSeparatorLabel } from './DateSeparator';
import { separatorStyles } from './styles';

const styles = StyleSheet.create({
	dateContainer: {
		gap: 12
	},
	unreadBar: {
		flex: 1,
		flexDirection: 'row',
		alignItems: 'center'
	},
	unreadText: {
		fontSize: 12,
		lineHeight: 16,
		flexShrink: 1,
		marginLeft: 8,
		...sharedStyles.textRegular
	}
});

const UnreadBar = (): ReactElement => {
	const { colors } = useTheme();

	return (
		<View style={styles.unreadBar}>
			<View style={[separatorStyles.line, { backgroundColor: colors.strokeError }]} />
			<Text style={[styles.unreadText, { color: colors.fontDanger }]}>{I18n.t('unread_messages')}</Text>
		</View>
	);
};

const MessageSeparator = ({ ts, unread }: { ts?: Date | string | null; unread?: boolean }): ReactElement | null => {
	const { colors } = useTheme();

	if (!ts && !unread) {
		return null;
	}

	if (ts && unread) {
		return (
			<View style={[separatorStyles.container, styles.dateContainer]}>
				<View style={[separatorStyles.line, { backgroundColor: colors.strokeError }]} />
				<DateSeparatorLabel ts={ts} />
				<UnreadBar />
			</View>
		);
	}
	if (ts) {
		return <DateSeparator ts={ts} />;
	}
	return (
		<View style={separatorStyles.container}>
			<UnreadBar />
		</View>
	);
};

export default MessageSeparator;
