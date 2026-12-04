import { type ReactElement } from 'react';
import { type PressableProps } from 'react-native';
import { styled } from '@tamagui/core';

import MessageActionTouchable from '~/containers/message/components/Touchable/MessageActionTouchable';

const ImageButton = styled(MessageActionTouchable, {
	flexDirection: 'column',
	borderRadius: 'x4'
});

interface IMessageButton {
	children: ReactElement;
	disabled?: boolean;
	onPress: () => void;
	accessibilityLabel?: string;
	accessibilityRole?: PressableProps['accessibilityRole'];
}

export const Button = ({
	children,
	onPress,
	disabled,
	accessibilityLabel,
	accessibilityRole = 'imagebutton'
}: IMessageButton) => {
	return (
		<ImageButton
			accessibilityLabel={accessibilityLabel}
			accessibilityRole={accessibilityRole}
			disabled={disabled}
			onPress={onPress}>
			{children}
		</ImageButton>
	);
};
