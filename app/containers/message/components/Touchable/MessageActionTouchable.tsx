import { type ReactNode, type FC } from 'react';
import { Pressable, type PressableProps } from 'react-native';

import { useMessageLongPress } from '~/containers/message/stores/MessageStore';

interface IProps extends PressableProps {
	children: ReactNode;
	onLongPress?: () => void;
}

const MessageActionTouchable: FC<IProps> = ({ children, onLongPress, ...props }) => {
	const onMessageLongPress = useMessageLongPress();

	return (
		<Pressable {...props} onLongPress={onLongPress ?? onMessageLongPress}>
			{children}
		</Pressable>
	);
};

export default MessageActionTouchable;
