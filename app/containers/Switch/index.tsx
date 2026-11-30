import { AccessibilityInfo, Switch as RNSwitch, type SwitchProps } from 'react-native';
import { type ReactElement } from 'react';

import { useTheme } from '~/theme';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import I18n from '~/i18n';
import { useIsNativeList } from '~/containers/List/native/context';
import NativeListToggle from '~/containers/List/native/components/Toggle';
import { haptics } from '~/lib/methods/helpers/haptics';

const Switch = (props: SwitchProps): ReactElement => {
	const { colors } = useTheme();
	const isNativeList = useIsNativeList();

	const onNativeListValueChange = (value: boolean) => {
		haptics.switchToggledOnAndroid(value);
		props.onValueChange?.(value);
	};

	if (isNativeList) {
		return (
			<NativeListToggle
				value={Boolean(props.value)}
				onValueChange={onNativeListValueChange}
				disabled={Boolean(props.disabled)}
				testID={props.testID}
				tintColor={colors.buttonBackgroundPrimaryDefault}
			/>
		);
	}

	const trackColor = {
		false: colors.strokeDark,
		true: colors.buttonBackgroundPrimaryDefault
	};

	const onValueChange = (value: boolean) => {
		haptics.switchToggledOnAndroid(value);
		props.onValueChange?.(value);
		if (isIOS) {
			AccessibilityInfo.announceForAccessibility(I18n.t(value ? 'Enabled' : 'Disabled'));
		}
	};

	return (
		<RNSwitch
			trackColor={trackColor}
			thumbColor={colors.fontPureWhite}
			ios_backgroundColor={colors.strokeDark}
			{...props}
			onValueChange={onValueChange}
		/>
	);
};

export default Switch;
