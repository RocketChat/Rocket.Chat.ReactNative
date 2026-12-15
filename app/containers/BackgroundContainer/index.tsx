import { type ReactElement } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '~/theme';
import sharedStyles from '~/views/Styles';
import { isLightTheme, themes } from '~/lib/constants/colors';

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
		<View style={styles.container}>
			<Image
				source={{ uri: isLightTheme(theme) ? 'message_empty_light' : 'message_empty_black' }}
				style={styles.image}
				accessibilityIgnoresInvertColors
			/>
			<ScrollView contentContainerStyle={styles.container} contentInsetAdjustmentBehavior='automatic'>
				{text && !loading ? <Text style={[styles.text, { color: themes[theme].fontHint }]}>{text}</Text> : null}
				{/* @ts-ignore */}
				{loading ? <ActivityIndicator style={styles.text} color={themes[theme].fontHint} /> : null}
			</ScrollView>
		</View>
	);
};

export default BackgroundContainer;
