import { type ComponentRef, type RefObject } from 'react';
import { Pressable, type PressableProps, type View } from 'react-native';
import { withKeyboardFocus } from 'react-native-external-keyboard';

import { useTheme } from '~/theme';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { useA11yGate } from '~/containers/message/stores/A11yGate';

const KeyboardPressable = withKeyboardFocus<PressableProps, unknown, ComponentRef<typeof View> | null>(Pressable);

type TTouchProps = Pick<
	PressableProps,
	| 'children'
	| 'disabled'
	| 'onPress'
	| 'onLongPress'
	| 'testID'
	| 'accessible'
	| 'accessibilityRole'
	| 'accessibilityLabel'
	| 'accessibilityHint'
	| 'accessibilityActions'
	| 'onAccessibilityAction'
> & {
	componentRef?: RefObject<ComponentRef<typeof View> | null>;
	background?: 'editing' | 'highlighted';
};

const Touch = ({
	children,
	disabled,
	onPress,
	onLongPress,
	testID,
	accessible,
	accessibilityRole,
	accessibilityLabel,
	accessibilityHint,
	accessibilityActions,
	onAccessibilityAction,
	componentRef,
	background
}: TTouchProps) => {
	const { colors } = useTheme();
	const keyboardNavigation = useA11yGate();
	const backgroundColor =
		background && { editing: colors.statusBackgroundWarning2, highlighted: colors.surfaceNeutral }[background];
	const ripple = isAndroid ? { color: colors.surfaceNeutral } : undefined;
	const style = isAndroid
		? { backgroundColor }
		: ({ pressed }: { pressed: boolean }) => ({ backgroundColor: pressed ? colors.surfaceNeutral : backgroundColor });

	if (!keyboardNavigation) {
		return (
			<Pressable
				ref={componentRef}
				onPress={onPress}
				onLongPress={onLongPress}
				testID={testID}
				accessible={accessible}
				accessibilityRole={accessibilityRole}
				accessibilityLabel={accessibilityLabel}
				accessibilityHint={accessibilityHint}
				accessibilityActions={accessibilityActions}
				onAccessibilityAction={onAccessibilityAction}
				disabled={disabled}
				focusable={!disabled}
				android_ripple={ripple}
				style={style}>
				{children}
			</Pressable>
		);
	}
	return (
		<KeyboardPressable
			componentRef={componentRef}
			canBeFocused={!disabled}
			onPress={onPress}
			onLongPress={onLongPress}
			testID={testID}
			accessible={accessible}
			accessibilityRole={accessibilityRole}
			accessibilityLabel={accessibilityLabel}
			accessibilityHint={accessibilityHint}
			accessibilityActions={accessibilityActions}
			onAccessibilityAction={onAccessibilityAction}
			disabled={disabled}
			focusable={!disabled}
			android_ripple={ripple}
			style={style}>
			{children}
		</KeyboardPressable>
	);
};

export default Touch;
