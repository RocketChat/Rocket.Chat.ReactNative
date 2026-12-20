import { type ComponentProps, type ComponentRef } from 'react';
import { Pressable, type PressableProps, type View } from 'react-native';
import { withKeyboardFocus } from 'react-native-external-keyboard';

import { useTheme } from '~/theme';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { useA11yGate } from '~/containers/message/stores/A11yGate';

const KeyboardPressable = withKeyboardFocus<PressableProps, unknown, ComponentRef<typeof View> | null>(Pressable);

type TTouchProps = Omit<ComponentProps<typeof KeyboardPressable>, 'style'> & {
	background?: 'editing' | 'highlighted';
};

const Touch = ({ disabled, background, ...props }: TTouchProps) => {
	const { colors } = useTheme();
	const keyboardNavigation = useA11yGate();
	const backgroundColor =
		background && { editing: colors.statusBackgroundWarning2, highlighted: colors.surfaceNeutral }[background];
	const pressableProps = {
		disabled,
		focusable: !disabled,
		android_ripple: isAndroid ? { color: colors.surfaceNeutral } : undefined,
		style: isAndroid
			? { backgroundColor }
			: ({ pressed }: { pressed: boolean }) => ({ backgroundColor: pressed ? colors.surfaceNeutral : backgroundColor })
	};

	if (!keyboardNavigation) {
		const { componentRef, ...touchProps } = props;
		return <Pressable {...(touchProps as PressableProps)} ref={componentRef} {...pressableProps} />;
	}
	return <KeyboardPressable {...props} {...pressableProps} canBeFocused={!disabled} />;
};

export default Touch;
