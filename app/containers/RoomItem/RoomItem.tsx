import { useMemo } from 'react';
import { styled, useTheme } from '@tamagui/core';

import Wrapper from './Wrapper';
import UnreadBadge from '../UnreadBadge';
import TypeIcon from './TypeIcon';
import LastMessage from './LastMessage';
import Title from './Title';
import UpdatedAt from './UpdatedAt';
import Touchable from './Touchable';
import Tag from './Tag';
import I18n from '~/i18n';
import { DisplayMode } from '~/lib/constants/constantDisplayMode';
import { type IRoomItemProps } from './interfaces';
import { formatLastMessage } from '~/lib/methods/formatLastMessage';
import useStatusAccessibilityLabel from '~/lib/hooks/useStatusAccessibilityLabel';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { CustomIcon } from '../CustomIcon';
import { Row } from '~/theme/tamagui/primitives';

const TitleRow = styled(Row, {
	width: '100%',
	alignItems: 'center',
	justifyContent: 'center'
});

const LastMessageRow = styled(Row, {
	flex: 1,
	alignItems: 'flex-start',
	gap: 'x4'
});

const UpdatedAtAndBadgeRow = styled(Row, {
	alignItems: 'center',
	gap: 'x8'
});

const RoomItem = ({
	rid,
	userId,
	type,
	prid,
	name,
	avatar,
	width,
	username,
	showLastMessage,
	status = 'offline',
	useRealName,
	isFocused,
	isGroupChat,
	isRead,
	date,
	favorite,
	lastMessage,
	alert,
	hideUnreadStatus,
	unread,
	userMentions,
	groupMentions,
	tunread,
	tunreadUser,
	tunreadGroup,
	testID,
	swipeEnabled = true,
	navigationSwipeEdgeWidth,
	onPress,
	onLongPress,
	onShowActions,
	onMoveToCategoryPress,
	teamMain,
	autoJoin,
	showAvatar,
	displayMode,
	sourceType,
	hideMentionStatus,
	accessibilityDate,
	abacAttributes,
	isInvited
}: IRoomItemProps) => {
	const theme = useTheme();
	const { isLargeFontScale } = useResponsiveLayout();
	const isUnread = alert && !hideUnreadStatus;
	const memoizedMessage = useMemo(
		() => formatLastMessage({ lastMessage, username, useRealName, showLastMessage, type }),
		[lastMessage, username, useRealName, showLastMessage, type]
	);
	const statusAccessibilityLabel = useStatusAccessibilityLabel({
		isGroupChat,
		status,
		prid,
		teamMain,
		type,
		userId,
		roomUserId: userId
	});
	const accessibilityLabel = `${name}. ${statusAccessibilityLabel}. ${accessibilityDate}. ${memoizedMessage}`;

	return (
		<Touchable
			onPress={onPress}
			onLongPress={onLongPress}
			onMoveToCategoryPress={onMoveToCategoryPress}
			width={width}
			favorite={favorite}
			isRead={isRead}
			rid={rid}
			type={type}
			isFocused={!!isFocused}
			swipeEnabled={swipeEnabled}
			navigationSwipeEdgeWidth={navigationSwipeEdgeWidth}
			displayMode={displayMode}>
			<Wrapper
				testID={testID}
				accessibilityLabel={accessibilityLabel}
				onShowActions={onShowActions}
				avatar={avatar}
				type={type}
				rid={rid}
				displayMode={displayMode}
				showAvatar={showAvatar}
				showLastMessage={!!showLastMessage}>
				{showLastMessage && displayMode === DisplayMode.Expanded ? (
					<>
						<TitleRow>
							<TypeIcon
								userId={userId}
								type={type}
								prid={prid}
								status={status}
								isGroupChat={isGroupChat}
								teamMain={teamMain}
								sourceType={sourceType}
								abacAttributes={abacAttributes}
								isUnread={isUnread}
							/>
							<Title name={name} isUnread={isUnread} />
							{autoJoin ? <Tag testID='auto-join-tag' name={I18n.t('Auto-join')} /> : null}
							{isLargeFontScale ? null : <UpdatedAt date={date} isUnread={isUnread} />}
						</TitleRow>
						<LastMessageRow testID='room-item-last-message-container'>
							<LastMessage
								lastMessage={lastMessage}
								type={type}
								showLastMessage={showLastMessage}
								username={username || ''}
								useRealName={useRealName}
								isUnread={isUnread}
							/>
							<UnreadBadge
								unread={unread}
								userMentions={userMentions}
								groupMentions={groupMentions}
								tunread={tunread}
								tunreadUser={tunreadUser}
								tunreadGroup={tunreadGroup}
								hideMentionStatus={hideMentionStatus}
								hideUnreadStatus={hideUnreadStatus}
							/>
							{isInvited ? (
								<CustomIcon
									size={24}
									name='mail'
									role='status'
									accessibilityLabel={I18n.t('Invited')}
									color={theme.badgeBackgroundLevel2.val}
								/>
							) : null}
						</LastMessageRow>
						{isLargeFontScale ? <UpdatedAt date={date} isUnread={isUnread} /> : null}
					</>
				) : (
					<>
						<TitleRow flex={1}>
							<TypeIcon
								userId={userId}
								type={type}
								prid={prid}
								status={status}
								isGroupChat={isGroupChat}
								teamMain={teamMain}
								sourceType={sourceType}
								abacAttributes={abacAttributes}
								isUnread={isUnread}
							/>
							<Title name={name} isUnread={isUnread} />
							{autoJoin ? <Tag name={I18n.t('Auto-join')} /> : null}
							{isInvited ? (
								<CustomIcon
									size={24}
									name='mail'
									role='status'
									accessibilityLabel={I18n.t('Invited')}
									color={theme.badgeBackgroundLevel2.val}
								/>
							) : null}

							<UpdatedAtAndBadgeRow>
								{isLargeFontScale ? null : <UpdatedAt date={date} isUnread={isUnread} />}
								<UnreadBadge
									unread={unread}
									userMentions={userMentions}
									groupMentions={groupMentions}
									tunread={tunread}
									tunreadUser={tunreadUser}
									tunreadGroup={tunreadGroup}
									hideMentionStatus={hideMentionStatus}
									hideUnreadStatus={hideUnreadStatus}
								/>
							</UpdatedAtAndBadgeRow>
						</TitleRow>
						{isLargeFontScale ? <UpdatedAt date={date} isUnread={isUnread} /> : null}
					</>
				)}
			</Wrapper>
		</Touchable>
	);
};

export default RoomItem;
