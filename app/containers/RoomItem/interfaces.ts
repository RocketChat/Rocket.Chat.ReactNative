import { type SharedValue } from 'react-native-reanimated';
import { type ReactElement } from 'react';

import { type TSupportedThemes } from '~/theme';
import { type TUserStatus } from '~/definitions/TUserStatus';
import { type ILastMessage } from '~/definitions/IMessage';
import { type SubscriptionType, type ISubscription } from '~/definitions/ISubscription';
import { type IOmnichannelSource } from '~/definitions/IRoom';

export interface ILeftActionsProps {
	transX: SharedValue<number>;
	isRead: boolean;
	width: number;
	onToggleReadPress(): void;
	displayMode: string;
}

export interface IRightActionsProps {
	transX: SharedValue<number>;
	favorite: boolean;
	width: number;
	toggleFav(): void;
	onMoveToCategoryPress?: () => void;
	onHidePress(): void;
	displayMode: string;
}

export interface ITitleProps {
	name: string;
	isUnread: boolean;
}

export interface IUpdatedAtProps {
	date: string;
	isUnread: boolean;
}

export interface IWrapperProps extends IIconOrAvatar {
	accessibilityLabel: string;
	testID?: string;
	accessibilityHint?: string;
	children: ReactElement;
	displayMode: string;
	showLastMessage: boolean;
}

export interface ITypeIconProps {
	userId: string | null;
	type: string;
	status: TUserStatus;
	prid: string;
	isGroupChat: boolean;
	teamMain: boolean;
	theme?: TSupportedThemes;
	size?: number;
	style?: object;
	sourceType: IOmnichannelSource;
	abacAttributes?: ISubscription['abacAttributes'];
	isUnread: boolean;
}

interface IRoomItemTouchables {
	toggleFav?: (rid: string, favorite: boolean) => Promise<void>;
	toggleRead?: (rid: string, tIsRead: boolean) => Promise<void>;
	hideChannel?: (rid: string, type: SubscriptionType) => Promise<void>;
	onPress: (item?: any) => void;
	onLongPress?: (item?: any) => void;
	onMoveToCategoryPress?: () => void;
}

interface IBaseRoomItem extends IRoomItemTouchables {
	[key: string]: any;
	showLastMessage?: boolean;
	useRealName: boolean;
	isFocused?: boolean;
	displayMode: string;
	showAvatar: boolean;
	swipeEnabled: boolean;
	navigationSwipeEdgeWidth?: number;
	autoJoin?: boolean;
	width: number;
	username?: string;
}

export interface IRoomItemContainerProps extends IBaseRoomItem {
	item: any;
	id?: string;
	getRoomTitle: (item: any) => string;
	getRoomAvatar: (item: any) => string;
	getIsRead?: (item: any) => boolean;
}

export type IRoomItemContentProps = Pick<
	IRoomItemContainerProps,
	| 'item'
	| 'id'
	| 'showLastMessage'
	| 'username'
	| 'useRealName'
	| 'autoJoin'
	| 'showAvatar'
	| 'displayMode'
	| 'getRoomTitle'
	| 'getRoomAvatar'
>;

export interface IRoomItemProps {
	showLastMessage?: boolean;
	useRealName: boolean;
	displayMode: string;
	showAvatar: boolean;
	autoJoin?: boolean;
	username?: string;
	rid: string;
	userId: string | null;
	type: SubscriptionType;
	prid: string;
	name: string;
	avatar: string;
	testID: string;
	status: TUserStatus;
	isGroupChat: boolean;
	isInvited?: boolean;
	teamMain: boolean;
	date: string;
	lastMessage: ILastMessage;
	alert: boolean;
	hideUnreadStatus: boolean;
	unread: number;
	userMentions: number;
	groupMentions: number;
	tunread: [];
	tunreadUser: [];
	tunreadGroup: [];
	size?: number;
	sourceType: IOmnichannelSource;
	hideMentionStatus?: boolean;
	accessibilityDate: string;
	abacAttributes?: ISubscription['abacAttributes'];
}

export interface ILastMessageProps {
	lastMessage: ILastMessage;
	type: SubscriptionType;
	showLastMessage: boolean;
	username: string;
	useRealName: boolean;
	isUnread: boolean;
}

export interface ITouchableProps extends IRoomItemTouchables {
	children: ReactElement;
	type: SubscriptionType;
	width: number;
	favorite: boolean;
	isRead: boolean;
	rid: string;
	isFocused: boolean;
	swipeEnabled: boolean;
	navigationSwipeEdgeWidth?: number;
	displayMode: string;
}

export interface IIconOrAvatar {
	avatar: string;
	type: string;
	rid: string;
	showAvatar: boolean;
}

export interface IRoomItem extends ISubscription {
	search?: boolean;
	outside?: boolean;
}
