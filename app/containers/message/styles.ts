import { StyleSheet } from 'react-native';

import { isTablet } from '~/lib/methods/helpers/deviceInfo';

export default StyleSheet.create({
	image: {
		width: '100%',
		minHeight: isTablet ? 300 : 200,
		borderRadius: 4,
		overflow: 'hidden'
	}
});
