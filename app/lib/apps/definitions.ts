// https://github.com/RocketChat/Rocket.Chat/tree/develop/packages/apps-engine/src/definition/ui

export const UIActionButtonContext = {
	ROOM_ACTION: 'roomAction',
	MESSAGE_BOX_ACTION: 'messageBoxAction',
	USER_DROPDOWN_ACTION: 'userDropdownAction'
} as const;

export type TUIActionButtonContext = (typeof UIActionButtonContext)[keyof typeof UIActionButtonContext];

export const RoomTypeFilter = {
	PUBLIC_CHANNEL: 'public_channel',
	PRIVATE_CHANNEL: 'private_channel',
	PUBLIC_TEAM: 'public_team',
	PRIVATE_TEAM: 'private_team',
	PUBLIC_DISCUSSION: 'public_discussion',
	PRIVATE_DISCUSSION: 'private_discussion',
	DIRECT: 'direct',
	DIRECT_MULTIPLE: 'direct_multiple',
	LIVE_CHAT: 'livechat'
} as const;

export type TRoomTypeFilter = (typeof RoomTypeFilter)[keyof typeof RoomTypeFilter];

export type TAppActionButtonCategory = 'default' | 'ai';

export interface IAppActionButtonWhen {
	roomTypes?: TRoomTypeFilter[];
	hasOnePermission?: string[];
	hasAllPermissions?: string[];
	hasOneRole?: string[];
	hasAllRoles?: string[];
}

export interface IAppActionButton {
	appId: string;
	actionId: string;
	context: TUIActionButtonContext;
	labelI18n: string;
	variant?: 'danger';
	when?: IAppActionButtonWhen;
	category?: TAppActionButtonCategory;
}

export type TAppActionButtonOf<C extends TUIActionButtonContext> = IAppActionButton & { context: C };

export type TRoomActionButton = TAppActionButtonOf<
	typeof UIActionButtonContext.ROOM_ACTION | typeof UIActionButtonContext.MESSAGE_BOX_ACTION
>;

export interface IAppActionButtonItem<B extends IAppActionButton = IAppActionButton> {
	id: string;
	label: string;
	button: B;
}

export const hasContext =
	<C extends TUIActionButtonContext>(context: C) =>
	(item: IAppActionButtonItem): item is IAppActionButtonItem<TAppActionButtonOf<C>> =>
		item.button.context === context;

export interface IAppActionButtonRoom {
	t?: string;
	teamMain?: boolean;
	prid?: string;
	uids?: string[];
}

export interface IAppLanguages {
	apps: {
		id: string;
		languages?: { [language: string]: { [key: string]: string } };
	}[];
}

export const getIdForActionButton = ({ appId, actionId }: IAppActionButton): string => `${appId}/${actionId}`;

type TTranslationsByKey = { [key: string]: string };
type TTranslationsByLanguage = { [language: string]: TTranslationsByKey };
export type TAppTranslations = { [appId: string]: TTranslationsByLanguage };
