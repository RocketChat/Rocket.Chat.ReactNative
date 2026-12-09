import { type ReactElement } from 'react';
import { Image, StyleSheet } from 'react-native';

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
			source={{ uri: `message_empty_${theme === 'dark' ? 'black' : theme}` }}
			style={styles.image}
			accessibilityIgnoresInvertColors
			testID='room-view-empty'
		/>
	);
};
