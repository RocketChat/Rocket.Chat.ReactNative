import { type ComponentRef, forwardRef, type ReactNode, type RefObject } from 'react';
import {
	View,
	StyleSheet,
	type ViewStyle,
	type StyleProp,
	type AccessibilityActionEvent,
	type AccessibilityProps,
	TouchableOpacity,
	TouchableHighlight,
	type TouchableHighlightProps,
	type TouchableOpacityProps,
	type TouchableWithoutFeedbackProps
} from 'react-native';
import { withKeyboardFocus } from 'react-native-external-keyboard';
import { useTheme } from '@tamagui/core';

import { isIOS } from '~/lib/methods/helpers/deviceInfo';

type TouchViewRef = ComponentRef<typeof View> | null;

export interface ITouchProps extends TouchableWithoutFeedbackProps {
	children: ReactNode;
	accessible?: boolean;
	accessibilityLabel?: string;
	accessibilityHint?: string;
	accessibilityActions?: AccessibilityProps['accessibilityActions'];
	onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
	testID?: string;
	rectButtonStyle?: StyleProp<ViewStyle>;
	enabled?: boolean;
	android_rippleColor?: string;
	componentRef?: RefObject<TouchViewRef>;
}

const KeyboardComponent = isIOS
	? withKeyboardFocus<TouchableOpacityProps, unknown, TouchViewRef>(TouchableOpacity)
	: withKeyboardFocus<TouchableHighlightProps, unknown, TouchViewRef>(TouchableHighlight);

const Touch = forwardRef<ComponentRef<typeof View>, ITouchProps>(
	(
		{
			children,
			onPress,
			android_rippleColor,
			accessible,
			accessibilityLabel,
			accessibilityHint,
			accessibilityActions,
			onAccessibilityAction,
			style,
			rectButtonStyle,
			enabled = true,
			componentRef,
			...props
		},
		ref
	) => {
		const theme = useTheme();
		// The background color must be applied to the RectButton, not the View.
		// If set on the View, the touch opacity animation won't work properly.
		const flattenedStyle = StyleSheet.flatten(style) || {};
		const {
			borderRadius,
			backgroundColor,
			marginBottom,
			margin,
			marginLeft,
			marginVertical,
			marginHorizontal,
			marginEnd,
			marginRight,
			marginStart,
			marginTop,
			...viewStyle
		} = flattenedStyle;
		// The margin should be applied to the parent component.
		// If set on the View, it will create an internal margin inside the RectButton.
		const marginStyles = {
			margin,
			marginBottom,
			marginLeft,
			marginVertical,
			marginHorizontal,
			marginEnd,
			marginRight,
			marginStart,
			marginTop
		};
		const touchableProps = isIOS ? {} : { underlayColor: android_rippleColor ?? theme.surfaceNeutral.val, activeOpacity: 1 };

		return (
			<KeyboardComponent
				ref={ref}
				componentRef={componentRef}
				onPress={onPress}
				accessible={accessible}
				accessibilityRole={props.accessibilityRole}
				accessibilityLabel={accessibilityLabel}
				accessibilityHint={accessibilityHint}
				accessibilityActions={accessibilityActions}
				onAccessibilityAction={onAccessibilityAction}
				style={[rectButtonStyle, marginStyles, { backgroundColor, borderRadius }]}
				{...touchableProps}
				{...props}
				disabled={!enabled}
				focusable={enabled}
				canBeFocused={enabled}>
				{/* The accessibility props live on the focusable Touchable above. The inner View is a
				    layout-only container; marking it accessible would create a second sibling node with
				    the same label, causing double VoiceOver announcements and confusing TalkBack swipe nav. */}
				<View style={viewStyle}>{children}</View>
			</KeyboardComponent>
		);
	}
);

export default Touch;
