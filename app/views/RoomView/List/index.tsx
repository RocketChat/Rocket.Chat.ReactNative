import { forwardRef, useEffect, useImperativeHandle, useMemo } from 'react';
import { View } from 'react-native';

import { useDebounce } from '~/lib/methods/helpers/debounce';
import EmptyRoom from './components/EmptyRoom';
import List from './components/List';
import { MessageRow } from '../components/MessageRow';
import styles from '../styles';
import { type IListContainerProps, type IListContainerRef, type IListProps } from '../definitions';
import { useMessages } from './hooks/useMessages';
import { useScroll } from './hooks/useScroll';

const ListContainer = forwardRef<IListContainerRef, IListContainerProps>(
	({ rid, tmid, t, onLongPress, showMessageInMainThread, hideSystemMessages, listRef, serverVersion }, ref) => {
		const [
			messages,
			fetchMessages,
			{ highTs, reseedWindowAt, loadOlderMessages, windowKey, initialMessageId, hasObservedWindow }
		] = useMessages({
			rid,
			tmid,
			showMessageInMainThread,
			hideSystemMessages,
			t,
			serverVersion
		});
		const isAnchored = highTs != null;
		const { jumpToBottom, jumpToMessage, cancelJumpToMessage, highlightedMessageId, isJumpScrolling } = useScroll({
			listRef,
			messages,
			highTs,
			reseedWindowAt,
			fetchMessages,
			tmid
		});

		const onStartReached = useDebounce(loadOlderMessages, 300);

		useEffect(() => onStartReached.cancel, [onStartReached]);

		useImperativeHandle(ref, () => ({
			jumpToMessage,
			cancelJumpToMessage,
			isMessageInWindow: (messageId: string) => messages.some(message => message.id === messageId)
		}));

		const listData = useMemo(() => messages.toReversed(), [messages]);
		const extraData = useMemo(() => ({ messages: listData, highlightedMessageId }), [listData, highlightedMessageId]);

		const renderItem: IListProps['renderItem'] = ({ item, index }) => (
			<MessageRow
				item={item}
				previousItem={listData[index - 1]}
				highlightedMessage={highlightedMessageId ?? undefined}
				onLongPress={onLongPress}
			/>
		);

		return (
			<>
				{hasObservedWindow && !isAnchored ? <EmptyRoom rid={rid} length={messages.length} /> : null}
				{!hasObservedWindow && !isAnchored ? (
					<View style={styles.container} />
				) : (
					<List
						listRef={listRef}
						data={listData}
						dataKey={windowKey}
						initialMessageId={initialMessageId}
						extraData={extraData}
						renderItem={renderItem}
						onStartReached={onStartReached}
						onDragStart={cancelJumpToMessage}
						jumpToBottom={jumpToBottom}
						isAnchored={isAnchored}
						isJumpScrolling={isJumpScrolling}
					/>
				)}
			</>
		);
	}
);

export default ListContainer;
