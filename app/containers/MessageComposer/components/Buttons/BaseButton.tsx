import { View, StyleSheet, useWindowDimensions } from 'react-native';

import { BorderlessButton } from '~/containers/GestureButtons';
import I18n from '~/i18n';
import { CustomIcon, type TIconsName } from '~/containers/CustomIcon';
import { useMessageComposerApi } from '~/containers/MessageComposer/context';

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

const ICON_SIZE = 24;
const FILLED_ICON_SIZE = 18;
const FILLED_SIZE = 32;

export const BaseButton = ({ accessibilityLabel, icon, color, backgroundColor, testID, onPress }: IBaseButton) => {
	const { setFocused } = useMessageComposerApi();
	const { fontScale } = useWindowDimensions();
	const size = (backgroundColor ? FILLED_SIZE : ICON_SIZE) * fontScale;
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
				<CustomIcon name={icon} size={backgroundColor ? FILLED_ICON_SIZE : ICON_SIZE} color={color} />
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
