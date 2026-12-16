import { View, StyleSheet, useWindowDimensions } from 'react-native';

import { BorderlessButton } from '~/containers/GestureButtons';
import I18n from '~/i18n';
import { CustomIcon, type TIconsName } from '~/containers/CustomIcon';
import { SEND_CIRCLE_SIZE, TOOLBAR_BUTTON_SIZE } from '~/containers/MessageComposer/constants';
import { useMessageComposerApi } from '~/containers/MessageComposer/context';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { type TColors } from '~/theme';

export interface IBaseButton {
	testID: string;
	accessibilityLabel: string;
	icon: TIconsName;
	color?: string;
	backgroundColor?: string;
	onPress(): void;
}

export const hitSlop = {
	top: 10,
	right: 10,
	bottom: 10,
	left: 10
};

const BARE_SIZES = { box: TOOLBAR_BUTTON_SIZE, icon: TOOLBAR_BUTTON_SIZE };
const FILLED_SIZES = { box: SEND_CIRCLE_SIZE, icon: 18 };

export const sendButtonColors = (colors: TColors, bareColor: string) =>
	hasLiquidGlass ? { color: colors.fontWhite, backgroundColor: colors.buttonBackgroundPrimaryDefault } : { color: bareColor };

export const BaseButton = ({ accessibilityLabel, icon, color, backgroundColor, testID, onPress }: IBaseButton) => {
	const { setFocused } = useMessageComposerApi();
	const { fontScale } = useWindowDimensions();
	const sizes = backgroundColor ? FILLED_SIZES : BARE_SIZES;
	const size = sizes.box * fontScale;
	const fill = backgroundColor
		? [styles.button, { width: size, height: size, borderRadius: size / 2, backgroundColor }]
		: undefined;

	return (
		<BorderlessButton style={[styles.button, { width: size, height: size }]} onPress={() => onPress()} hitSlop={hitSlop}>
			<View
				accessible
				accessibilityLabel={I18n.t(accessibilityLabel)}
				accessibilityRole='button'
				collapsable={false}
				testID={testID}
				style={fill}
				onFocus={() => setFocused(true)}>
				<CustomIcon name={icon} size={sizes.icon} color={color} />
			</View>
		</BorderlessButton>
	);
};

const styles = StyleSheet.create({
	button: {
		alignItems: 'center',
		justifyContent: 'center'
	}
});
