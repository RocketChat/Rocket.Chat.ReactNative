import { type ComponentRef, type RefObject } from 'react';
import { Pressable, type PressableProps, type View } from 'react-native';
import { withKeyboardFocus } from 'react-native-external-keyboard';

import { useTheme } from '~/theme';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { useA11yGate } from '~/containers/message/stores/A11yGate';

const KeyboardPressable = withKeyboardFocus<PressableProps, unknown, ComponentRef<typeof View> | null>(Pressable);

type TTouchProps = Omit<PressableProps, 'style'> & {
	componentRef?: RefObject<ComponentRef<typeof View> | null>;
	background?: 'editing' | 'highlighted';
};

const Touch = ({ disabled, background, componentRef, ...props }: TTouchProps) => {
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
		return <Pressable {...props} ref={componentRef} {...pressableProps} />;
	}
	return <KeyboardPressable {...props} componentRef={componentRef} {...pressableProps} canBeFocused={!disabled} />;
};

export default Touch;
