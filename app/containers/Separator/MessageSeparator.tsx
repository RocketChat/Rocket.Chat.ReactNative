import { type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import I18n from '~/i18n';
import sharedStyles from '~/views/Styles';
import { useTheme } from '~/theme';
import { DateSeparatorLabel } from './DateSeparator';
import { separatorStyles } from './styles';

const styles = StyleSheet.create({
	container: {
		gap: 12
	},
	trailing: {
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

const MessageSeparator = ({ ts, unread }: { ts?: Date | string | null; unread?: boolean }): ReactElement | null => {
	const { colors } = useTheme();

	if (!ts && !unread) {
		return null;
	}

	const lineStyle = [separatorStyles.line, { backgroundColor: unread ? colors.strokeError : colors.strokeExtraLight }];

	return (
		<View style={[separatorStyles.container, styles.container]}>
			{ts ? (
				<>
					<View style={lineStyle} />
					<DateSeparatorLabel ts={ts} />
				</>
			) : null}
			<View style={styles.trailing}>
				<View style={lineStyle} />
				{unread ? <Text style={[styles.unreadText, { color: colors.fontDanger }]}>{I18n.t('unread_messages')}</Text> : null}
			</View>
		</View>
	);
};

export default MessageSeparator;
