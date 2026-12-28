import { StyleSheet } from 'react-native';

import sharedStyles from '../Styles';

export const styles = StyleSheet.create({
	container: {
		...sharedStyles.containerScrollView,
		paddingTop: 32,
		gap: 8
	},
	title: {
		fontSize: 22,
		lineHeight: 30,
		...sharedStyles.textBold
	},
	description: {
		fontSize: 16,
		lineHeight: 22,
		...sharedStyles.textRegular
	},
	changePasswordButton: {
		marginBottom: 0
	},
	separator: {
		marginVertical: 16
	},
	content: {
		gap: 32
	}
});
