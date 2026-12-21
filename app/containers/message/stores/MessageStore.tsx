'use no memo';

import { useSyncLayout } from '@legendapp/list/react-native';
import { createContext, use, useEffect, useLayoutEffect, useState, type ReactElement, type ReactNode } from 'react';
import { createStore, useStore } from 'zustand';
import { Keyboard } from 'react-native';
import { type Root } from '@rocket.chat/message-parser';

import { type IAttachment } from '~/definitions/IAttachment';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { getAttachmentTranslation, getMessageSeparators, getMessageTranslation, type TMessageSeparators } from '../utils';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '~/lib/constants/keys';
import { messagesStatus } from '~/lib/constants/messagesStatus';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import openLink from '~/lib/methods/helpers/openLink';
import { useTheme } from '~/theme';
import {
	useIsArchived,
	useRoomTranslateLanguage,
	useBroadcast,
	useCloseEmojiAndAction,
	useIsThreadRoom,
	useJumpToMessage,
	useMessageGroupingPeriod,
	useMessageUser,
	useOnThreadPress,
	useOnDiscussionPress
} from './MessageRoomStore';

type MessageStoreState = {
	tick: number;
	item: TAnyMessageModel;
	previousItem?: TAnyMessageModel;
	isIgnored: boolean;
	manualUnignored: boolean;
	reveal: () => void;
	onPress?: () => void;
	onLongPress?: (item: TAnyMessageModel) => void;
	threadBadgeColor?: string;
};

const createMessageStore = (
	initial: Pick<MessageStoreState, 'item' | 'previousItem' | 'isIgnored' | 'onPress' | 'onLongPress' | 'threadBadgeColor'>
) =>
	createStore<MessageStoreState>(set => ({
		tick: 0,
		manualUnignored: false,
		reveal: () => set({ manualUnignored: true }),
		...initial
	}));

const MessageStateContext = createContext<MessageStoreState | null>(null);

const useMessageState = (): MessageStoreState => {
	const state = use(MessageStateContext);
	if (!state) {
		throw new Error('Message hooks must be used within a MessageProvider');
	}
	return state;
};

const useMessageStore = <T,>(selector: (state: MessageStoreState) => T): T => selector(useMessageState());

export const useMessageItem = (): TAnyMessageModel => useMessageStore(s => s.item);

export const useMessageField = <T,>(selector: (item: TAnyMessageModel) => T): T => selector(useMessageState().item);

const RECORD_BOOKKEEPING_FIELDS = new Set(['_status', '_changed', '_updated_at']);

const storedFieldValues = (model: TAnyMessageModel): unknown[] | undefined => {
	const raw = (model as { _raw?: Record<string, unknown> })._raw;
	if (!raw) {
		return undefined;
	}
	return Object.keys(raw)
		.filter(field => !RECORD_BOOKKEEPING_FIELDS.has(field))
		.map(field => raw[field]);
};

const groupingFieldValues = (model: TAnyMessageModel): unknown[] => [
	model.id,
	model.ts instanceof Date ? model.ts.getTime() : model.ts,
	model.u?.username,
	model.groupable,
	model.tmid,
	model.t,
	model.status
];

const sameValues = (previous: unknown[] | undefined, next: unknown[] | undefined): boolean =>
	!!previous && !!next && previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));

// Plain REST objects (no experimentalSubscribe) never emit again after the initial render.
const subscribeToChanges = (
	model: TAnyMessageModel,
	readValues: (model: TAnyMessageModel) => unknown[] | undefined,
	onChange: () => void
) => {
	if (typeof model.experimentalSubscribe !== 'function') return undefined;
	let values = readValues(model);
	return model.experimentalSubscribe(() => {
		const nextValues = readValues(model);
		if (sameValues(values, nextValues)) {
			return;
		}
		values = nextValues;
		onChange();
	});
};

export const MessageProvider = ({
	item,
	previousItem,
	onPress,
	onLongPress,
	threadBadgeColor,
	isIgnored,
	children
}: {
	item: TAnyMessageModel;
	previousItem?: TAnyMessageModel;
	onPress?: () => void;
	onLongPress?: (item: TAnyMessageModel) => void;
	threadBadgeColor?: string;
	isIgnored?: boolean;
	children: ReactNode;
}): ReactElement => {
	const syncLayout = useSyncLayout();
	const [store] = useState(() =>
		createMessageStore({ item, previousItem, isIgnored: isIgnored ?? false, onPress, onLongPress, threadBadgeColor })
	);

	useLayoutEffect(() => {
		const current = store.getState();
		const ignored = isIgnored ?? false;
		if (
			current.item !== item ||
			current.previousItem !== previousItem ||
			current.onPress !== onPress ||
			current.onLongPress !== onLongPress ||
			current.threadBadgeColor !== threadBadgeColor ||
			current.isIgnored !== ignored
		) {
			store.setState({
				item,
				previousItem,
				onPress,
				onLongPress,
				threadBadgeColor,
				isIgnored: ignored,
				manualUnignored: current.isIgnored === ignored && current.manualUnignored
			});
		}
	}, [store, item, previousItem, onPress, onLongPress, threadBadgeColor, isIgnored]);

	useEffect(() => {
		const onChange = () => {
			store.setState(s => ({ tick: s.tick + 1 }));
			syncLayout();
		};
		const unsubscribeItem = subscribeToChanges(item, storedFieldValues, onChange);
		const unsubscribePrevious = previousItem ? subscribeToChanges(previousItem, groupingFieldValues, onChange) : undefined;
		return () => {
			unsubscribeItem?.();
			unsubscribePrevious?.();
		};
	}, [item, previousItem, store, syncLayout]);

	const state = useStore(store);
	return <MessageStateContext.Provider value={state}>{children}</MessageStateContext.Provider>;
};

export const useReactions = (): TAnyMessageModel['reactions'] => useMessageField(item => item.reactions);

export const useUrls = (): TAnyMessageModel['urls'] => useMessageField(item => item.urls);

export const useBlocks = (): Pick<TAnyMessageModel, 'blocks' | 'id'> =>
	useMessageStore(s => ({ blocks: s.item.blocks, id: s.item.id }));

export const useDiscussion = (): Pick<TAnyMessageModel, 'dcount' | 'dlm'> =>
	useMessageStore(s => ({ dcount: s.item.dcount, dlm: s.item.dlm }));

export const useThreadData = (): Pick<TAnyMessageModel, 'tcount' | 'tlm' | 'tmid' | 'id'> =>
	useMessageStore(s => ({ tcount: s.item.tcount, tlm: s.item.tlm, tmid: s.item.tmid, id: s.item.id }));

export const useRepliedThreadData = (): Pick<TAnyMessageModel, 'tmid' | 'tmsg' | 'id'> =>
	useMessageStore(s => ({ tmid: s.item.tmid, tmsg: s.item.tmsg, id: s.item.id }));

export const useMessageAuthor = (): Pick<TAnyMessageModel, 'u' | 'alias' | 'role'> =>
	useMessageStore(s => ({ u: s.item.u, alias: s.item.alias, role: s.item.role }));

export const useIsOwnMessage = (): boolean => {
	const author = useMessageStore(s => s.item.u);
	const user = useMessageUser();
	return author?._id === user?.id;
};

export const useAvatar = (): Pick<TAnyMessageModel, 'avatar' | 'emoji'> =>
	useMessageStore(s => ({ avatar: s.item.avatar, emoji: s.item.emoji }));

export const useContentData = (): Pick<TAnyMessageModel, 'mentions' | 'channels' | 'comment' | 'attachments' | 't'> =>
	useMessageStore(s => ({
		mentions: s.item.mentions,
		channels: s.item.channels,
		comment: s.item.comment,
		attachments: s.item.attachments,
		t: s.item.t
	}));

export const useInfoData = (): Pick<TAnyMessageModel, 't' | 'comment'> =>
	useMessageStore(s => ({ t: s.item.t, comment: s.item.comment }));

export const useAttachments = (): TAnyMessageModel['attachments'] => useMessageField(item => item.attachments);

export const useMessageHeaderMeta = (): Pick<TAnyMessageModel, 'ts' | 'unread' | 'pinned' | 't'> =>
	useMessageStore(s => ({ ts: s.item.ts, unread: s.item.unread, pinned: s.item.pinned, t: s.item.t }));

export const useMessageSeparators = ({
	item,
	previousItem,
	lastSeen = null
}: {
	item: TAnyMessageModel;
	previousItem?: TAnyMessageModel;
	lastSeen?: Date | null;
}): TMessageSeparators => useMessageStore(() => getMessageSeparators(previousItem, item, lastSeen));

const computeIsHeader = (
	prev: TAnyMessageModel | undefined,
	item: TAnyMessageModel,
	broadcast: boolean,
	Message_GroupingPeriod: number | undefined,
	hasError: boolean
): boolean => {
	if (hasError || (prev && prev.status === messagesStatus.ERROR)) {
		return true;
	}
	// Grouping only applies to DB models with a Date ts; REST-sourced messages carry a string ts and are always headers.
	if (!prev || Message_GroupingPeriod == null || !(prev.ts instanceof Date) || !(item.ts instanceof Date)) {
		return true;
	}
	if (
		prev.ts.toDateString() === item.ts.toDateString() &&
		prev.u?.username === item.u?.username &&
		!(prev.groupable === false || item.groupable === false || broadcast === true) &&
		item.ts.getTime() - prev.ts.getTime() < Message_GroupingPeriod * 1000 &&
		prev.tmid === item.tmid &&
		item.t !== 'rm' &&
		prev.t !== 'rm'
	) {
		return false;
	}
	return true;
};

export const useMessageGrouping = (): boolean => {
	const broadcast = useBroadcast();
	const Message_GroupingPeriod = useMessageGroupingPeriod();
	return useMessageStore(s =>
		computeIsHeader(s.previousItem, s.item, !!broadcast, Message_GroupingPeriod, s.item.status === messagesStatus.ERROR)
	);
};

export const useThreadPosition = (): { isThreadReply: boolean; isThreadSequential: boolean } => {
	const isThreadRoom = useIsThreadRoom();
	return useMessageStore(s => {
		if (isThreadRoom) {
			return { isThreadReply: false, isThreadSequential: false };
		}
		const isThreadReply = !!(
			s.previousItem &&
			s.item.tmid &&
			s.previousItem.tmid !== s.item.tmid &&
			s.previousItem.id !== s.item.tmid
		);
		return { isThreadReply, isThreadSequential: !!s.item.tmid };
	});
};

export const useMessageStatus = (): { hasError: boolean; isTemp: boolean } =>
	useMessageStore(s => ({
		hasError: s.item.status === messagesStatus.ERROR,
		isTemp: s.item.status === messagesStatus.TEMP || s.item.status === messagesStatus.ERROR
	}));

export const useIsEncrypted = (): boolean => useMessageField(item => item.t === E2E_MESSAGE_TYPE && item.e2e !== E2E_STATUS.DONE);

const isInfoMessage = (item: TAnyMessageModel) =>
	!!item.t && !['e2e', 'discussion-created', 'jitsi_call_started', 'videoconf'].includes(item.t as string);

export const useIsInfoMessage = (): boolean => useMessageField(isInfoMessage);

export const useIsEdited = (): boolean => useMessageField(item => (item.editedBy && !!item.editedBy.username) ?? false);

export const useMessageId = (): TAnyMessageModel['id'] => useMessageField(item => item.id);

export const useReplies = (): TAnyMessageModel['replies'] => useMessageField(item => item.replies);

const autoTranslateLanguageFor = (
	item: TAnyMessageModel,
	username: string | undefined,
	roomTranslateLanguage: string | undefined
): string | undefined =>
	roomTranslateLanguage && item.autoTranslate && item.u?.username !== username ? roomTranslateLanguage : undefined;

export const useTranslateLanguage = (): string | undefined => {
	const roomTranslateLanguage = useRoomTranslateLanguage();
	const user = useMessageUser();
	return useMessageStore(s => autoTranslateLanguageFor(s.item, user?.username, roomTranslateLanguage));
};

export interface IAttachmentDescription {
	msg?: string;
	md?: Root;
}

const useIsE2EMessage = (): boolean => useMessageField(item => item.t === E2E_MESSAGE_TYPE);

export const useAttachmentDescription = (): ((attachment: IAttachment) => IAttachmentDescription) => {
	const translateLanguage = useTranslateLanguage();
	const isE2EMessage = useIsE2EMessage();

	return attachment => {
		const translation = getAttachmentTranslation(attachment, translateLanguage);
		return {
			msg: translation ?? attachment.description,
			md: isE2EMessage || translation ? undefined : attachment.descriptionMd
		};
	};
};

export const useMessageText = (): { messageText: TAnyMessageModel['msg']; isTranslated: boolean } => {
	const user = useMessageUser();
	const roomTranslateLanguage = useRoomTranslateLanguage();
	return useMessageStore(s => {
		let messageText = s.item.msg;
		let isTranslated = false;
		const language = autoTranslateLanguageFor(s.item, user?.username, roomTranslateLanguage);
		if (language) {
			const translated = getMessageTranslation(s.item, language);
			isTranslated = !!translated;
			messageText = translated || messageText;
		}
		return { messageText, isTranslated };
	});
};

export const useMarkdownData = (): Pick<TAnyMessageModel, 'msg' | 'md' | 'mentions' | 'channels'> => {
	const { messageText, isTranslated } = useMessageText();
	const isE2EMessage = useIsE2EMessage();
	const { md, mentions, channels } = useMessageStore(s => ({
		md: s.item.md,
		mentions: s.item.mentions,
		channels: s.item.channels
	}));
	return { msg: messageText, md: isE2EMessage || isTranslated ? undefined : md, mentions, channels };
};

export const useThreadBadgeColor = (): string | undefined => useMessageStore(s => s.threadBadgeColor);

export const useMessageIgnored = (): boolean => useMessageStore(s => (s.manualUnignored ? false : s.isIgnored));

export const useRevealIgnored = (): (() => void) => useMessageStore(s => s.reveal);

// Single source of truth for pressability, shared by the Touch gate, long-press guard and
// press guard. longPressable drops encrypted messages (tap can still open a thread; the action
// sheet is suppressed); revealsIgnored is tappable ∧ isIgnored (a tap reveals instead of pressing).
export const useMessageTouchable = (): { tappable: boolean; longPressable: boolean; revealsIgnored: boolean } => {
	const archived = useIsArchived();
	return useMessageStore(({ item, isIgnored, manualUnignored }) => {
		const tappable =
			!archived &&
			!isInfoMessage(item) &&
			item.status !== messagesStatus.ERROR &&
			item.status !== messagesStatus.TEMP &&
			item.t !== 'jitsi_call_started';
		const encrypted = item.t === E2E_MESSAGE_TYPE && item.e2e !== E2E_STATUS.DONE;
		return { tappable, longPressable: tappable && !encrypted, revealsIgnored: tappable && isIgnored && !manualUnignored };
	});
};

export const useMessageLongPress = (): (() => void) => {
	const item = useMessageItem();
	const { longPressable } = useMessageTouchable();
	const onLongPress = useMessageStore(s => s.onLongPress);
	return () => {
		if (!longPressable) {
			return;
		}
		onLongPress?.(item);
	};
};

export const useOnLinkPress = (): ((link: string) => void) => {
	const item = useMessageItem();
	const jumpToMessage = useJumpToMessage();
	const { theme } = useTheme();
	return (link: string) => {
		const isMessageLink = !!item.attachments?.some((att: IAttachment) => att?.message_link === link);
		if (isMessageLink && jumpToMessage) {
			return jumpToMessage(link);
		}
		openLink(link, theme);
	};
};

export const useMessagePress = (): (() => void) => {
	const item = useMessageItem();
	const isThreadRoom = useIsThreadRoom();
	const onPress = useMessageStore(s => s.onPress);
	const onThreadPress = useOnThreadPress();
	const onDiscussionPress = useOnDiscussionPress();
	const closeEmojiAndAction = useCloseEmojiAndAction();
	const { revealsIgnored } = useMessageTouchable();
	const revealIgnored = useRevealIgnored();

	const handlePress = useDebounce(
		() => {
			if (revealsIgnored) {
				return revealIgnored();
			}
			if (onPress) {
				return onPress();
			}
			Keyboard.dismiss();
			if ((item.tlm || item.tmid) && !isThreadRoom) {
				onThreadPress?.(item);
			}
			if (item.dlm && onDiscussionPress) {
				onDiscussionPress(item.drid);
			}
		},
		300,
		{ leading: true, trailing: false }
	);

	return () => {
		if (closeEmojiAndAction) {
			return closeEmojiAndAction(handlePress);
		}
		return handlePress();
	};
};
