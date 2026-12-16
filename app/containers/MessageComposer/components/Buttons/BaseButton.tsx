import { View, StyleSheet, useWindowDimensions } from 'react-native';

import { BorderlessButton } from '~/containers/GestureButtons';
import I18n from '~/i18n';
import { CustomIcon, type TIconsName } from '~/containers/CustomIcon';
import { TOOLBAR_BUTTON_SIZE } from '~/containers/MessageComposer/constants';
import { useMessageComposerApi } from '~/containers/MessageComposer/context';

export interface IBaseButton {
	testID: string;
	accessibilityLabel: string;
	icon: TIconsName;
	color?: string;
	onPress(): void;
}

export const hitSlop = {
	top: 10,
	right: 10,
	bottom: 10,
	left: 10
};

export const BaseButton = ({ accessibilityLabel, icon, color, testID, onPress }: IBaseButton) => {
	const { setFocused } = useMessageComposerApi();
	const { fontScale } = useWindowDimensions();
	const size = TOOLBAR_BUTTON_SIZE * fontScale;

	return (
		<BorderlessButton style={[styles.button, { width: size, height: size }]} onPress={() => onPress()} hitSlop={hitSlop}>
			<View
				accessible
				accessibilityLabel={I18n.t(accessibilityLabel)}
				accessibilityRole='button'
				collapsable={false}
				testID={testID}
				onFocus={() => setFocused(true)}>
				<CustomIcon name={icon} size={TOOLBAR_BUTTON_SIZE} color={color} />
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
