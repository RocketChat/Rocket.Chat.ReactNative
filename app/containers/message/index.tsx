import { memo } from 'react';

import MessageTouchable from './components/Touchable/MessageTouchable';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import MessageSeparator from '../Separator/MessageSeparator';
import { MessageProvider, useMessageSeparators } from './stores/MessageStore';

interface IMessageContainerProps {
	item: TAnyMessageModel;
	previousItem?: TAnyMessageModel;
	lastSeen?: Date | null;
	withSeparators?: boolean;
	isIgnored?: boolean;
	highlighted?: boolean;
	onLongPress?: (item: TAnyMessageModel) => void;
	threadBadgeColor?: string;
	onPress?: () => void;
	isPreview?: boolean;
}

const MessageSeparators = ({ lastSeen }: Pick<IMessageContainerProps, 'lastSeen'>) => {
	const { dateSeparator, showUnreadSeparator } = useMessageSeparators(lastSeen);
	return <MessageSeparator ts={dateSeparator} unread={showUnreadSeparator} />;
};

const MessageContainer = (props: IMessageContainerProps) => {
	const { item, previousItem, lastSeen, withSeparators } = props;
	return (
		<MessageProvider
			item={item}
			previousItem={previousItem}
			onPress={props.onPress}
			onLongPress={props.onLongPress}
			threadBadgeColor={props.threadBadgeColor}
			isIgnored={props.isIgnored}>
			{withSeparators ? <MessageSeparators lastSeen={lastSeen} /> : null}
			<MessageTouchable isPreview={props.isPreview} highlighted={props.highlighted} />
		</MessageProvider>
	);
};

export default memo(MessageContainer);
