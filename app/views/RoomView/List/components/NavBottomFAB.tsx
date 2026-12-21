import { type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { CustomIcon } from '~/containers/CustomIcon';
import { GlassSurface } from '~/containers/GlassSurface';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { useTheme } from '~/theme';
import Touch from '~/containers/Touch';
import { EDGE_DISTANCE } from '../constants';
import i18n from '~/i18n';

const styles = StyleSheet.create({
	container: {
		position: 'absolute',
		right: EDGE_DISTANCE
	},
	button: {
		borderRadius: 25
	},
	content: {
		width: 50,
		height: 50,
		borderRadius: 25,
		alignItems: 'center',
		justifyContent: 'center'
	}
});

interface INavBottomFAB {
	visible: boolean;
	onPress: () => void;
	bottomInset?: number;
}

const NavBottomFAB = ({ visible, onPress, bottomInset = 0 }: INavBottomFAB): ReactElement | null => {
	const { colors } = useTheme();

	if (!visible) {
		return null;
	}

	return (
		<View style={[styles.container, { bottom: EDGE_DISTANCE + bottomInset }]}>
			<GlassSurface shape='button'>
				<Touch
					underlayColor={hasLiquidGlass ? 'transparent' : undefined}
					accessible
					accessibilityLabel={i18n.t('Jump_to_last_message')}
					onPress={onPress}
					style={[styles.button, !hasLiquidGlass && { backgroundColor: colors.surfaceRoom }]}
					testID='nav-jump-to-bottom'>
					<View style={[styles.content, !hasLiquidGlass && { borderWidth: 1, borderColor: colors.strokeLight }]}>
						<CustomIcon name='chevron-down' size={36} />
					</View>
				</Touch>
			</GlassSurface>
		</View>
	);
};

export default NavBottomFAB;
