import { type ComponentProps, type ComponentRef } from 'react';
import { Pressable, type PressableProps, type View } from 'react-native';
import { withKeyboardFocus } from 'react-native-external-keyboard';

import { useTheme } from '~/theme';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';

const KeyboardPressable = withKeyboardFocus<PressableProps, unknown, ComponentRef<typeof View> | null>(Pressable);

type TTouchProps = Omit<ComponentProps<typeof KeyboardPressable>, 'style'> & {
	backgroundColor?: string;
};

const Touch = ({ disabled, backgroundColor, ...props }: TTouchProps) => {
	const { colors } = useTheme();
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
