'use no memo';

import { useSyncLayout } from '@legendapp/list/react-native';
import {
	createContext,
	use,
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useState,
	type ReactElement,
	type ReactNode
} from 'react';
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
	item: TAnyMessageModel;
	previousItem?: TAnyMessageModel;
	isIgnored: boolean;
	manualUnignored: boolean;
	reveal: () => void;
	onPress?: () => void;
	onLongPress?: (item: TAnyMessageModel) => void;
	threadBadgeColor?: string;
};

const MessageStateContext = createContext<MessageStoreState | null>(null);

const useMessageState = (): MessageStoreState => {
	const state = use(MessageStateContext);
	if (!state) {
		throw new Error('Message hooks must be used within a MessageProvider');
	}
	return state;
};

const useFromMessageState = <T,>(selector: (state: MessageStoreState) => T): T => selector(useMessageState());

export const useMessageItem = (): TAnyMessageModel => useFromMessageState(s => s.item);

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
	renderedValues: unknown[] | undefined,
	onChange: () => void
) => {
	if (typeof model.experimentalSubscribe !== 'function') return undefined;
	let values = renderedValues;
	const unsubscribe = model.experimentalSubscribe(() => {
		const nextValues = readValues(model);
		if (sameValues(values, nextValues)) {
			return;
		}
		values = nextValues;
		onChange();
	});
	const valuesAtSubscribe = readValues(model);
	if (!sameValues(values, valuesAtSubscribe)) {
		values = valuesAtSubscribe;
		onChange();
	}
	return unsubscribe;
};

const useRecordChanges = (
	record: TAnyMessageModel | undefined,
	readValues: (model: TAnyMessageModel) => unknown[] | undefined,
	onChange: () => void
) => {
	const renderedValues = useMemo(() => (record ? readValues(record) : undefined), [record, readValues]);
	useEffect(
		() => (record ? subscribeToChanges(record, readValues, renderedValues, onChange) : undefined),
		[record, readValues, renderedValues, onChange]
	);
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
	const ignored = isIgnored ?? false;
	const [, countChange] = useReducer((count: number) => count + 1, 0);
	const [manualUnignored, setManualUnignored] = useState(false);
	if (!ignored && manualUnignored) {
		setManualUnignored(false);
	}
	const reveal = useCallback(() => setManualUnignored(true), []);

	const onRecordChange = useCallback(() => {
		countChange();
		syncLayout();
	}, [syncLayout]);
	useRecordChanges(item, storedFieldValues, onRecordChange);
	useRecordChanges(previousItem, groupingFieldValues, onRecordChange);

	const state = { item, previousItem, isIgnored: ignored, manualUnignored, reveal, onPress, onLongPress, threadBadgeColor };
	return <MessageStateContext.Provider value={state}>{children}</MessageStateContext.Provider>;
};

export const useReactions = (): TAnyMessageModel['reactions'] => useMessageField(item => item.reactions);

export const useUrls = (): TAnyMessageModel['urls'] => useMessageField(item => item.urls);

export const useBlocks = (): Pick<TAnyMessageModel, 'blocks' | 'id'> =>
	useFromMessageState(s => ({ blocks: s.item.blocks, id: s.item.id }));

export const useDiscussion = (): Pick<TAnyMessageModel, 'dcount' | 'dlm'> =>
	useFromMessageState(s => ({ dcount: s.item.dcount, dlm: s.item.dlm }));

export const useThreadData = (): Pick<TAnyMessageModel, 'tcount' | 'tlm' | 'tmid' | 'id'> =>
	useFromMessageState(s => ({ tcount: s.item.tcount, tlm: s.item.tlm, tmid: s.item.tmid, id: s.item.id }));

export const useRepliedThreadData = (): Pick<TAnyMessageModel, 'tmid' | 'tmsg' | 'id'> =>
	useFromMessageState(s => ({ tmid: s.item.tmid, tmsg: s.item.tmsg, id: s.item.id }));

export const useMessageAuthor = (): Pick<TAnyMessageModel, 'u' | 'alias' | 'role'> =>
	useFromMessageState(s => ({ u: s.item.u, alias: s.item.alias, role: s.item.role }));

export const useIsOwnMessage = (): boolean => {
	const author = useFromMessageState(s => s.item.u);
	const user = useMessageUser();
	return author?._id === user?.id;
};

export const useAvatar = (): Pick<TAnyMessageModel, 'avatar' | 'emoji'> =>
	useFromMessageState(s => ({ avatar: s.item.avatar, emoji: s.item.emoji }));

export const useContentData = (): Pick<TAnyMessageModel, 'mentions' | 'channels' | 'comment' | 'attachments' | 't'> =>
	useFromMessageState(s => ({
		mentions: s.item.mentions,
		channels: s.item.channels,
		comment: s.item.comment,
		attachments: s.item.attachments,
		t: s.item.t
	}));

export const useInfoData = (): Pick<TAnyMessageModel, 't' | 'comment'> =>
	useFromMessageState(s => ({ t: s.item.t, comment: s.item.comment }));

export const useAttachments = (): TAnyMessageModel['attachments'] => useMessageField(item => item.attachments);

export const useMessageHeaderMeta = (): Pick<TAnyMessageModel, 'ts' | 'unread' | 'pinned' | 't'> =>
	useFromMessageState(s => ({ ts: s.item.ts, unread: s.item.unread, pinned: s.item.pinned, t: s.item.t }));

export const useMessageSeparators = (lastSeen: Date | null = null): TMessageSeparators =>
	useFromMessageState(s => getMessageSeparators(s.previousItem, s.item, lastSeen));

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
	return useFromMessageState(s =>
		computeIsHeader(s.previousItem, s.item, !!broadcast, Message_GroupingPeriod, s.item.status === messagesStatus.ERROR)
	);
};

export const useThreadPosition = (): { isThreadReply: boolean; isThreadSequential: boolean } => {
	const isThreadRoom = useIsThreadRoom();
	return useFromMessageState(s => {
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
	useFromMessageState(s => ({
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
	return useFromMessageState(s => autoTranslateLanguageFor(s.item, user?.username, roomTranslateLanguage));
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
	return useFromMessageState(s => {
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
	const { md, mentions, channels } = useFromMessageState(s => ({
		md: s.item.md,
		mentions: s.item.mentions,
		channels: s.item.channels
	}));
	return { msg: messageText, md: isE2EMessage || isTranslated ? undefined : md, mentions, channels };
};

export const useThreadBadgeColor = (): string | undefined => useFromMessageState(s => s.threadBadgeColor);

export const useMessageIgnored = (): boolean => useFromMessageState(s => (s.manualUnignored ? false : s.isIgnored));

export const useRevealIgnored = (): (() => void) => useFromMessageState(s => s.reveal);

// Single source of truth for pressability, shared by the Touch gate, long-press guard and
// press guard. longPressable drops encrypted messages (tap can still open a thread; the action
// sheet is suppressed); revealsIgnored is tappable ∧ isIgnored (a tap reveals instead of pressing).
export const useMessageTouchable = (): { tappable: boolean; longPressable: boolean; revealsIgnored: boolean } => {
	const archived = useIsArchived();
	return useFromMessageState(({ item, isIgnored, manualUnignored }) => {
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
	const onLongPress = useFromMessageState(s => s.onLongPress);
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
	const onPress = useFromMessageState(s => s.onPress);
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
