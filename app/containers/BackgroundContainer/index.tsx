import { type ReactElement } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '~/theme';
import sharedStyles from '~/views/Styles';
import { themes } from '~/lib/constants/colors';
import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';

export interface IBackgroundContainer {
	text?: string;
	loading?: boolean;
}

const styles = StyleSheet.create({
	container: {
		flex: 1
	},
	image: {
		width: '100%',
		height: '100%',
		position: 'absolute'
	},
	text: {
		position: 'absolute',
		top: 60,
		left: 0,
		right: 0,
		fontSize: 16,
		paddingHorizontal: 24,
		...sharedStyles.textRegular,
		...sharedStyles.textAlignCenter
	}
});

const BackgroundContainer = ({ text, loading }: IBackgroundContainer): ReactElement => {
	const { theme } = useTheme();
	return (
		<View style={hasNativeHeaderBar ? [styles.container, { backgroundColor: themes[theme].surfaceTint }] : styles.container}>
			<Image source={{ uri: `message_empty_${theme}` }} style={styles.image} accessibilityIgnoresInvertColors />
			<ScrollView contentContainerStyle={styles.container} contentInsetAdjustmentBehavior='automatic'>
				{text && !loading ? <Text style={[styles.text, { color: themes[theme].fontHint }]}>{text}</Text> : null}
				{/* @ts-ignore */}
				{loading ? <ActivityIndicator style={styles.text} color={themes[theme].fontHint} /> : null}
			</ScrollView>
		</View>
	);
};

export default BackgroundContainer;
