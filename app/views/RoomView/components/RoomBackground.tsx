import { type ReactElement } from 'react';
import { Image, StyleSheet } from 'react-native';

import { isLightTheme } from '~/lib/constants/colors';
import { useTheme } from '~/theme';

const styles = StyleSheet.create({
	image: {
		width: '100%',
		height: '100%',
		position: 'absolute'
	}
});

export const RoomBackground = (): ReactElement => {
	const { theme } = useTheme();
	return (
		<Image
			source={{ uri: isLightTheme(theme) ? 'message_empty_light' : 'message_empty_black' }}
			style={styles.image}
			accessibilityIgnoresInvertColors
			testID='room-view-empty'
		/>
	);
};
