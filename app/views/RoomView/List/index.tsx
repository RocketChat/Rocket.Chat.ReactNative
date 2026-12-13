import { forwardRef, useEffect, useImperativeHandle } from 'react';
import { View } from 'react-native';

import { useDebounce } from '~/lib/methods/helpers/debounce';
import EmptyRoom from './components/EmptyRoom';
import List from './components/List';
import { MessageRow } from '../components/MessageRow';
import styles from '../styles';
import { type IListContainerProps, type IListContainerRef, type IListProps } from '../definitions';
import { useMessages } from './hooks/useMessages';
import { useScroll } from './hooks/useScroll';
import { useIsFirstPagePending } from './hooks/useIsFirstPagePending';

const ListContainer = forwardRef<IListContainerRef, IListContainerProps>(
	({ rid, tmid, t, onLongPress, showMessageInMainThread, hideSystemMessages, listRef, serverVersion }, ref) => {
		const [messages, fetchMessages, { highTs, reseedWindowAt, loadOlderMessages, windowKey }] = useMessages({
			rid,
			tmid,
			showMessageInMainThread,
			hideSystemMessages,
			t,
			serverVersion
		});
		const isFirstPagePending = useIsFirstPagePending(messages.length);
		const isAnchored = highTs != null;
		const isListHeld = isFirstPagePending && !isAnchored;
		const { jumpToBottom, jumpToMessage, cancelJumpToMessage, highlightedMessageId, isJumpScrolling } = useScroll({
			listRef,
			isListHeld,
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

		const listData = messages.toReversed();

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
				<EmptyRoom rid={rid} length={messages.length} />
				{isListHeld ? (
					<View style={styles.container} />
				) : (
					<List
						listRef={listRef}
						data={listData}
						dataKey={windowKey}
						extraData={highlightedMessageId}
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
