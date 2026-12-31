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

const MessageSeparators = (row: Pick<IMessageContainerProps, 'item' | 'previousItem' | 'lastSeen'>) => {
	const { dateSeparator, showUnreadSeparator } = useMessageSeparators(row);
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
			{withSeparators ? <MessageSeparators item={item} previousItem={previousItem} lastSeen={lastSeen} /> : null}
			<MessageTouchable isPreview={props.isPreview} highlighted={props.highlighted} />
		</MessageProvider>
	);
};

export default memo(MessageContainer);
