import { View, StyleSheet } from 'react-native';

import { BorderlessButton } from '~/containers/GestureButtons';
import I18n from '~/i18n';
import { CustomIcon, type TIconsName } from '~/containers/CustomIcon';
import { sendCircleSize, TOOLBAR_BUTTON_SIZE } from '~/containers/MessageComposer/constants';
import { useMessageComposerApi } from '~/containers/MessageComposer/context';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { useTheme } from '~/theme';

export interface IBaseButton {
	testID: string;
	accessibilityLabel: string;
	icon: TIconsName;
	color?: string;
	variant?: 'toolbar' | 'send';
	onPress(): void;
}

export const hitSlop = {
	top: 10,
	right: 10,
	bottom: 10,
	left: 10
};

const SEND_ICON_SIZE = 18;

export const BaseButton = ({ accessibilityLabel, icon, color, variant = 'toolbar', testID, onPress }: IBaseButton) => {
	const { setFocused } = useMessageComposerApi();
	const { colors } = useTheme();
	const { fontScaleLimited } = useResponsiveLayout();
	const sendCircle = variant === 'send' && hasLiquidGlass;
	const size = sendCircle ? sendCircleSize(fontScaleLimited) : TOOLBAR_BUTTON_SIZE * fontScaleLimited;
	const fill = sendCircle
		? [
				styles.button,
				{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.buttonBackgroundPrimaryDefault }
			]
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
				<CustomIcon
					name={icon}
					size={sendCircle ? SEND_ICON_SIZE : TOOLBAR_BUTTON_SIZE}
					color={sendCircle ? colors.fontWhite : color}
				/>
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
