import { type ComponentProps, type ComponentRef } from 'react';
import { Pressable, type PressableProps, type View } from 'react-native';
import { withKeyboardFocus } from 'react-native-external-keyboard';

import { useTheme } from '~/theme';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';

const KeyboardPressable = withKeyboardFocus<PressableProps, unknown, ComponentRef<typeof View> | null>(Pressable);

type TTouchProps = Omit<ComponentProps<typeof KeyboardPressable>, 'style'> & {
	background?: 'editing' | 'highlighted';
};

const Touch = ({ disabled, background, ...props }: TTouchProps) => {
	const { colors } = useTheme();
	const backgroundColor =
		background && { editing: colors.statusBackgroundWarning2, highlighted: colors.surfaceNeutral }[background];
	return (
		<KeyboardPressable
			{...props}
			disabled={disabled}
			focusable={!disabled}
			canBeFocused={!disabled}
			android_ripple={isAndroid ? { color: colors.surfaceNeutral } : undefined}
			style={
				isAndroid
					? { backgroundColor }
					: ({ pressed }) => ({ backgroundColor: pressed ? colors.surfaceNeutral : backgroundColor })
			}
		/>
	);
};

export default Touch;
