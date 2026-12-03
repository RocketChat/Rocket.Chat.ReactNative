import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '@tamagui/core';

import RCActivityIndicator from '~/containers/ActivityIndicator';
import { CustomIcon, type TIconsName } from '~/containers/CustomIcon';

const styles = StyleSheet.create({
	background: {
		position: 'absolute',
		borderWidth: 0,
		top: 0,
		left: 0,
		bottom: 0,
		right: 0
	},
	indicator: {
		position: 'absolute',
		justifyContent: 'center',
		alignItems: 'center'
	}
});

const OverlayComponent = ({
	loading = false,
	style = {},
	iconName,
	showBackground = true
}: {
	loading: boolean;
	style: StyleProp<ViewStyle>;
	iconName: TIconsName;
	showBackground?: boolean;
}) => {
	const theme = useTheme();

	return (
		<>
			{showBackground ? <View style={[style, styles.background, { backgroundColor: theme.surfaceNeutral.val }]} /> : null}
			<View style={[style, styles.indicator]}>
				{loading ? <RCActivityIndicator size={54} /> : <CustomIcon name={iconName} size={54} />}
			</View>
		</>
	);
};

export default OverlayComponent;
