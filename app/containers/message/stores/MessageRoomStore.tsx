import { createContext, use, useContext, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { createStore, useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { createSelector } from 'reselect';

import { type IUseRoomMessageHandlersResult } from '~/definitions/IRoomMessageHandlers';
import { type IUser } from '~/definitions/IUser';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useLiveRef } from '~/lib/hooks/useLiveRef';
import { useSetting } from '~/lib/hooks/useSetting';
import { getUserSelector } from '~/selectors/login';
import { type IApplicationState } from '~/definitions/redux';

type LiveCallbacks = {
	jumpToMessage?: (link: string) => void;
	closeEmojiAndAction?: (action?: (params?: unknown) => void, params?: unknown) => void;
	reactionInit?: (messageId: string) => void;
	errorActionsShow?: (item: TAnyMessageModel) => void;
};

export type MessageRoomState = LiveCallbacks & {
	handlers?: Handlers;
	rid?: string;
	isThreadRoom?: boolean;
	tmid?: string;
	archived?: boolean;
	broadcast?: boolean;
	isReadReceiptEnabled?: boolean;
	Message_GroupingPeriod?: number;
	timeFormat?: string;
	autoTranslateRoom?: boolean;
	autoTranslateLanguage?: string;
};

type MessageRoomSnapshot = { [K in keyof Required<MessageRoomState>]: MessageRoomState[K] };

type LiveCallbacksSnapshot = { [K in keyof Required<LiveCallbacks>]: LiveCallbacks[K] };

export const createMessageRoomStore = (initial: MessageRoomState) => createStore<MessageRoomState>(() => ({ ...initial }));

export type MessageRoomStore = ReturnType<typeof createMessageRoomStore>;

export const MessageRoomStoreContext = createContext<MessageRoomStore | null>(null);

type MessageUser = Pick<IUser, 'id' | 'username' | 'token'>;

type MessageSettings = {
	user: MessageUser;
	baseUrl: string;
	showRealName: boolean;
	embedLinks: boolean;
};

const selectMessageUser = createSelector(
	[
		(state: IApplicationState) => getUserSelector(state).id,
		(state: IApplicationState) => getUserSelector(state).username,
		(state: IApplicationState) => getUserSelector(state).token
	],
	(id, username, token): MessageUser => ({ id, username, token })
);

const selectMessageSettings = createSelector(
	[
		selectMessageUser,
		(state: IApplicationState) => state.server.server,
		(state: IApplicationState) => state.settings.UI_Use_Real_Name as boolean,
		(state: IApplicationState) => state.settings.API_Embed as boolean
	],
	(user, baseUrl, showRealName, embedLinks): MessageSettings => ({ user, baseUrl, showRealName, embedLinks })
);

const MessageSettingsContext = createContext<MessageSettings | null>(null);

const useMessageSettings = (): MessageSettings => {
	const settings = use(MessageSettingsContext);
	if (!settings) {
		throw new Error('Message room hooks must be used within a MessageRoomProvider');
	}
	return settings;
};

const useMessageRoomStore = <T,>(selector: (state: MessageRoomState) => T): T => {
	const store = useContext(MessageRoomStoreContext);
	if (!store) {
		throw new Error('Message room hooks must be used within a MessageRoomProvider');
	}
	return useStore(store, selector);
};

type Handlers = Partial<IUseRoomMessageHandlersResult>;

const LIVE_CALLBACK_NAMES = ['jumpToMessage', 'closeEmojiAndAction', 'reactionInit', 'errorActionsShow'] as const;

const HANDLER_NAME_SET: Record<keyof IUseRoomMessageHandlersResult, true> = {
	blockAction: true,
	navToRoomInfo: true,
	handleEnterCall: true,
	onDiscussionPress: true,
	onThreadPress: true,
	onEncryptedPress: true,
	showAttachment: true,
	onReactionPress: true,
	onReactionLongPress: true,
	replyBroadcast: true,
	fetchThreadName: true,
	toggleFollowThread: true,
	onAnswerButtonPress: true
};

const HANDLER_NAMES = Object.keys(HANDLER_NAME_SET) as (keyof IUseRoomMessageHandlersResult)[];

type AnyFunction = (...args: any[]) => any;

const useStableFunctions = <T extends Partial<Record<Name, AnyFunction>>, Name extends string>(
	source: T | undefined,
	names: readonly Name[]
): { [K in Name]: T[K] | undefined } => {
	const latest = useLiveRef(source);
	const [stableByName] = useState(
		() =>
			Object.fromEntries(
				names.map(name => [name, (...args: unknown[]) => (latest.current?.[name] as AnyFunction | undefined)?.(...args)])
			) as Record<Name, AnyFunction>
	);
	const suppliedNames = names.filter(name => !!source?.[name]).join(',');

	return useMemo(() => {
		const supplied = new Set(suppliedNames.split(','));
		return Object.fromEntries(names.map(name => [name, supplied.has(name) ? stableByName[name] : undefined])) as {
			[K in Name]: T[K] | undefined;
		};
	}, [names, stableByName, suppliedNames]);
};

export const MessageRoomProvider = ({ children, ...state }: { children: ReactNode } & MessageRoomState): ReactElement => {
	const settings = useAppSelector(selectMessageSettings);
	const timeFormatSetting = useSetting('Message_TimeFormat') as string;
	const timeFormat = state.timeFormat ?? timeFormatSetting;
	const callbacks: LiveCallbacksSnapshot = useStableFunctions(state, LIVE_CALLBACK_NAMES);
	const handlers: Handlers = useStableFunctions(state.handlers, HANDLER_NAMES);
	const [store] = useState(() => createMessageRoomStore({ ...state, ...callbacks, handlers, timeFormat }));

	useEffect(() => {
		const snapshot: MessageRoomSnapshot = {
			...callbacks,
			handlers,
			rid: state.rid,
			isThreadRoom: state.isThreadRoom,
			tmid: state.tmid,
			timeFormat,
			autoTranslateRoom: state.autoTranslateRoom,
			autoTranslateLanguage: state.autoTranslateLanguage,
			archived: state.archived,
			broadcast: state.broadcast,
			isReadReceiptEnabled: state.isReadReceiptEnabled,
			Message_GroupingPeriod: state.Message_GroupingPeriod
		};
		store.setState(snapshot);
	}, [
		callbacks,
		handlers,
		state.rid,
		state.isThreadRoom,
		state.tmid,
		timeFormat,
		state.autoTranslateRoom,
		state.autoTranslateLanguage,
		state.archived,
		state.broadcast,
		state.isReadReceiptEnabled,
		state.Message_GroupingPeriod,
		store
	]);

	return (
		<MessageSettingsContext.Provider value={settings}>
			<MessageRoomStoreContext.Provider value={store}>{children}</MessageRoomStoreContext.Provider>
		</MessageSettingsContext.Provider>
	);
};

export const useJumpToMessage = (): ((link: string) => void) | undefined => useMessageRoomStore(s => s.jumpToMessage);
export const useCloseEmojiAndAction = (): MessageRoomState['closeEmojiAndAction'] =>
	useMessageRoomStore(s => s.closeEmojiAndAction);

export const useReactionInit = (): MessageRoomState['reactionInit'] => useMessageRoomStore(s => s.reactionInit);
export const useErrorActionsShow = (): MessageRoomState['errorActionsShow'] => useMessageRoomStore(s => s.errorActionsShow);
export const useNavToRoomInfo = (): IUseRoomMessageHandlersResult['navToRoomInfo'] | undefined =>
	useMessageRoomStore(s => s.handlers?.navToRoomInfo);
export const useShowAttachment = (): IUseRoomMessageHandlersResult['showAttachment'] | undefined =>
	useMessageRoomStore(s => s.handlers?.showAttachment);
export const useBlockAction = (): IUseRoomMessageHandlersResult['blockAction'] | undefined =>
	useMessageRoomStore(s => s.handlers?.blockAction);
export const useHandleEnterCall = (): IUseRoomMessageHandlersResult['handleEnterCall'] | undefined =>
	useMessageRoomStore(s => s.handlers?.handleEnterCall);
export const useOnDiscussionPress = (): IUseRoomMessageHandlersResult['onDiscussionPress'] | undefined =>
	useMessageRoomStore(s => s.handlers?.onDiscussionPress);
export const useOnThreadPress = (): IUseRoomMessageHandlersResult['onThreadPress'] | undefined =>
	useMessageRoomStore(s => s.handlers?.onThreadPress);
export const useOnEncryptedPress = (): IUseRoomMessageHandlersResult['onEncryptedPress'] | undefined =>
	useMessageRoomStore(s => s.handlers?.onEncryptedPress);
export const useOnReactionPress = (): IUseRoomMessageHandlersResult['onReactionPress'] | undefined =>
	useMessageRoomStore(s => s.handlers?.onReactionPress);
export const useOnReactionLongPress = (): IUseRoomMessageHandlersResult['onReactionLongPress'] | undefined =>
	useMessageRoomStore(s => s.handlers?.onReactionLongPress);
export const useReplyBroadcast = (): IUseRoomMessageHandlersResult['replyBroadcast'] | undefined =>
	useMessageRoomStore(s => s.handlers?.replyBroadcast);
export const useFetchThreadName = (): IUseRoomMessageHandlersResult['fetchThreadName'] | undefined =>
	useMessageRoomStore(s => s.handlers?.fetchThreadName);
export const useToggleFollowThread = (): IUseRoomMessageHandlersResult['toggleFollowThread'] | undefined =>
	useMessageRoomStore(s => s.handlers?.toggleFollowThread);
export const useOnAnswerButtonPress = (): IUseRoomMessageHandlersResult['onAnswerButtonPress'] | undefined =>
	useMessageRoomStore(s => s.handlers?.onAnswerButtonPress);
export const useIsArchived = (): boolean | undefined => useMessageRoomStore(s => s.archived);
export const useIsReadReceiptEnabled = (): boolean | undefined => useMessageRoomStore(s => s.isReadReceiptEnabled);

export const useRid = (): string | undefined => useMessageRoomStore(s => s.rid);
export const useMessageUser = (): MessageUser => useMessageSettings().user;
export const useBaseUrl = (): string => useMessageSettings().baseUrl;
export const useShowRealName = (): boolean => useMessageSettings().showRealName;
export const useEmbedLinks = (): boolean => useMessageSettings().embedLinks;
export const useBroadcast = (): boolean | undefined => useMessageRoomStore(s => s.broadcast);
export const useTimeFormat = (): string | undefined => useMessageRoomStore(s => s.timeFormat);
export const useIsThreadRoom = (): boolean | undefined => useMessageRoomStore(s => s.isThreadRoom);
export const useMessageGroupingPeriod = (): number | undefined => useMessageRoomStore(s => s.Message_GroupingPeriod);

export const useAutoTranslate = (): { autoTranslateRoom?: boolean; autoTranslateLanguage?: string } =>
	useMessageRoomStore(
		useShallow(s => ({ autoTranslateRoom: s.autoTranslateRoom, autoTranslateLanguage: s.autoTranslateLanguage }))
	);

export const useRoomTranslateLanguage = (): string | undefined =>
	useMessageRoomStore(s => (s.autoTranslateRoom ? s.autoTranslateLanguage : undefined));
