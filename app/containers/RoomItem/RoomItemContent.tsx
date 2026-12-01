import { memo } from 'react';

import { isGroupChat } from '~/lib/methods/helpers/isGroupChat';
import { formatDate, formatDateAccessibility } from '~/lib/methods/helpers/room';
import { isInviteSubscription } from '~/lib/methods/isInviteSubscription';
import { type IRoomItemContentProps } from './interfaces';
import RoomItem from './RoomItem';
import { useRoomSnapshot } from './hooks/useRoomSnapshot';

const RoomItemContent = memo(
	({
		item,
		id,
		showLastMessage,
		username,
		useRealName,
		autoJoin,
		showAvatar,
		displayMode,
		getRoomTitle,
		getRoomAvatar
	}: IRoomItemContentProps) => {
		const room = useRoomSnapshot(item);
		const name = getRoomTitle(room);
		const isGroup = isGroupChat(room);

		return (
			<RoomItem
				name={name}
				avatar={getRoomAvatar(room)}
				isGroupChat={isGroup}
				isInvited={isInviteSubscription(room)}
				date={room.roomUpdatedAt && formatDate(room.roomUpdatedAt)}
				accessibilityDate={formatDateAccessibility(room.roomUpdatedAt)}
				rid={room.rid}
				userId={room.t === 'd' && id && !isGroup ? id : null}
				testID={`rooms-list-view-item-${name}`}
				type={room.t}
				prid={room.prid}
				hideUnreadStatus={room.hideUnreadStatus}
				hideMentionStatus={room.hideMentionStatus}
				alert={room.alert || room.tunread?.length}
				lastMessage={room.lastMessage}
				showLastMessage={showLastMessage}
				username={username}
				useRealName={useRealName}
				unread={room.unread}
				userMentions={room.userMentions}
				groupMentions={room.groupMentions}
				tunread={room.tunread}
				tunreadUser={room.tunreadUser}
				tunreadGroup={room.tunreadGroup}
				teamMain={room.teamMain}
				autoJoin={autoJoin}
				showAvatar={showAvatar}
				displayMode={displayMode}
				status={room.t === 'l' ? room?.visitor?.status : null}
				sourceType={room.t === 'l' ? room.source : null}
				abacAttributes={room.abacAttributes}
			/>
		);
	}
);

export default RoomItemContent;
