import { forwardRef, useEffect, useImperativeHandle } from 'react';

import { useDebounce } from '~/lib/methods/helpers/debounce';
import EmptyRoom from './components/EmptyRoom';
import List from './components/List';
import { MessageRow } from '../components/MessageRow';
import { type IListContainerProps, type IListContainerRef, type IListProps } from '../definitions';
import { useMessages } from './hooks/useMessages';
import { useScroll } from './hooks/useScroll';

const ListContainer = forwardRef<IListContainerRef, IListContainerProps>(
	({ rid, tmid, t, onLongPress, showMessageInMainThread, hideSystemMessages, flatListRef, serverVersion }, ref) => {
		const [messages, messagesIds, fetchMessages, { highTs, setHighTs, loadOlderMessages, growWindowToTs }] = useMessages({
			rid,
			tmid,
			showMessageInMainThread,
			hideSystemMessages,
			t,
			serverVersion
		});
		const {
			jumpToBottom,
			jumpToMessage,
			cancelJumpToMessage,
			handleScrollToIndexFailed,
			handleDragStart,
			highlightedMessageId,
			isReleasing
		} = useScroll({
			flatListRef,
			messages,
			messagesIds,
			highTs,
			setHighTs,
			fetchMessages,
			tmid
		});

		const onEndReached = useDebounce(loadOlderMessages, 300);

		useEffect(() => onEndReached.cancel, [onEndReached]);

		useImperativeHandle(ref, () => ({
			jumpToMessage,
			cancelJumpToMessage,
			isMessageInWindow: (messageId: string) => messagesIds.current?.includes(messageId) ?? false,
			growThreadWindowToTarget: growWindowToTs
		}));

		const renderItem: IListProps['renderItem'] = ({ item, index }) => (
			<MessageRow
				item={item}
				previousItem={messages[index + 1]}
				highlightedMessage={highlightedMessageId ?? undefined}
				onLongPress={onLongPress}
			/>
		);

		return (
			<>
				<EmptyRoom rid={rid} length={messages.length} />
				<List
					flatListRef={flatListRef}
					data={messages}
					renderItem={renderItem}
					onEndReached={onEndReached}
					onScrollToIndexFailed={handleScrollToIndexFailed}
					onDragStart={handleDragStart}
					jumpToBottom={jumpToBottom}
					isAnchored={highTs != null}
					maintainVisibleContentPosition={
						isReleasing
							? undefined
							: {
									minIndexForVisible: 0,
									autoscrollToTopThreshold: 0
								}
					}
				/>
			</>
		);
	}
);

export default ListContainer;
