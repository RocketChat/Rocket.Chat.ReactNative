import { StyleSheet } from 'react-native';

import { CONTENT_SPACING } from './constants';

export const rowStyles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: CONTENT_SPACING
	},
	title: {
		flexShrink: 1,
		fontSize: 17,
		fontWeight: '500'
	}
});
