import { StyleSheet, View } from 'react-native';
import { type ReactElement } from 'react';

import { BorderlessButton } from '~/containers/GestureButtons';
import i18n from '~/i18n';
import { useTheme } from '~/theme';
import { CustomIcon } from '~/containers/CustomIcon';
import { hitSlop } from '../Buttons/BaseButton';

export const ReviewButton = ({ onPress }: { onPress: Function }): ReactElement => {
	const { colors } = useTheme();
	return (
		<BorderlessButton
			style={[
				styles.button,
				{
					backgroundColor: colors.buttonBackgroundPrimaryDefault
				}
			]}
			onPress={() => onPress()}
			hitSlop={hitSlop}>
			<View accessible accessibilityLabel={i18n.t('Review_message')} accessibilityRole='button'>
				<CustomIcon name={'arrow-right'} size={24} color={colors.buttonFontPrimary} />
			</View>
		</BorderlessButton>
	);
};

const styles = StyleSheet.create({
	button: {
		alignItems: 'center',
		justifyContent: 'center',
		width: 32,
		height: 32,
		borderRadius: 16
	}
});
