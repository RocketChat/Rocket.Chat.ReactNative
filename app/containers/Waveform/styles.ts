import { I18nManager, StyleSheet } from 'react-native';

import { BAR_WIDTH } from './layoutBars';

export default StyleSheet.create({
	track: {
		flex: 1,
		height: 28,
		minWidth: 0
	},
	bars: {
		flex: 1,
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-around'
	},
	bar: {
		width: BAR_WIDTH,
		flexShrink: 0,
		borderRadius: BAR_WIDTH / 2,
		backgroundColor: 'black'
	},
	unplayed: {
		flex: 1
	},
	played: {
		...StyleSheet.absoluteFill,
		transformOrigin: I18nManager.isRTL ? 'right' : 'left'
	}
});
