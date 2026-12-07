import { memo } from 'react';

import { fromSubscription, useRoomStore } from '../stores/RoomStoreContext';
import { useRoomScreen } from '../stores/RoomScreenContext';
import Message from '~/containers/message';
import { UploadStatusContext } from '~/containers/message/components/UploadStatus';
import { getMessageSeparators } from '~/containers/message/utils';
import LoadMore from '../LoadMore';
import { MESSAGE_TYPE_ANY_LOAD, MessageTypeLoad } from '~/lib/constants/messageTypeLoad';
import { type RoomType } from '~/definitions/IRoom';
import { useThreadBadgeColor } from '../hooks/useThreadBadgeColor';
import { type TMessageRowProps } from '../definitions';
import { useUploadStatus } from '../List/hooks/useUploadStatus';

const useIsIgnored = (authorId?: string): boolean =>
	useRoomStore(fromSubscription(room => (authorId ? (room.ignored?.includes(authorId) ?? false) : false), false));

export const MessageRow = memo(function MessageRow({
	item,
	previousItem,
	highlightedMessage,
	onLongPress,
	upload
}: TMessageRowProps) {
	const rid = useRoomStore(s => s.room.rid);
	const uploadStatus = useUploadStatus(upload, rid);
	const t = useRoomStore(s => s.room.t) as RoomType;
	const isIgnored = useIsIgnored(item?.u?._id);
	const threadBadgeColor = useThreadBadgeColor(item.id);
	const { lastSeen } = useRoomScreen();

	if (item.t && MESSAGE_TYPE_ANY_LOAD.includes(item.t as MessageTypeLoad)) {
		const { dateSeparator, showUnreadSeparator } = getMessageSeparators(previousItem, item, lastSeen);
		const runOnRender = item.t === MessageTypeLoad.MORE && (!previousItem || !!previousItem.tmid);
		return (
			<LoadMore
				rid={rid}
				t={t}
				loaderId={item.id}
				type={item.t}
				runOnRender={runOnRender}
				dateSeparator={dateSeparator}
				showUnreadSeparator={showUnreadSeparator}
			/>
		);
	}

	const sentMessageProps = upload
		? {}
		: { isIgnored, lastSeen, onLongPress, threadBadgeColor, highlighted: highlightedMessage === item.id };

	return (
		<UploadStatusContext value={uploadStatus}>
			<Message item={item} previousItem={previousItem} withSeparators {...sentMessageProps} />
		</UploadStatusContext>
	);
});
