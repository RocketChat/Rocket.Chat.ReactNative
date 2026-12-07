import { useCallback, useMemo, useState } from 'react';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { tsToMs } from '~/lib/dayjs';
import { getSentFileIds, getUploadedFileId, type IPendingMessages } from '../mergePendingMessages';

const NO_KEYS = new Map<string, string>();

const getUploadAttemptKey = (tempMessage: TAnyMessageModel) => `${tempMessage.id}@${tsToMs(tempMessage.ts)}`;

const listPendingMessages = ({ sending, failed }: IPendingMessages) => [...sending, ...failed];

const findSentFileIds = (messages: TAnyMessageModel[]) => new Set(messages.flatMap(getSentFileIds));

const findNewAttemptKeys = (
	pendingMessages: IPendingMessages,
	messages: TAnyMessageModel[],
	attemptKeysByFileId: ReadonlyMap<string, string>
): [fileId: string, attemptKey: string][] => {
	const newAttempts = listPendingMessages(pendingMessages).flatMap(tempMessage => {
		const fileId = getUploadedFileId(tempMessage);
		return fileId && !attemptKeysByFileId.has(fileId) ? [[fileId, getUploadAttemptKey(tempMessage)] as [string, string]] : [];
	});
	if (!newAttempts.length) {
		return newAttempts;
	}
	const alreadySentFileIds = findSentFileIds(messages);
	return newAttempts.filter(([fileId]) => !alreadySentFileIds.has(fileId));
};

const mapMessagesToRowKeys = (
	pendingMessages: IPendingMessages,
	messages: TAnyMessageModel[],
	attemptKeysByFileId: ReadonlyMap<string, string>
): ReadonlyMap<string, string> => {
	const pending = listPendingMessages(pendingMessages);
	if (!pending.length && !attemptKeysByFileId.size) {
		return NO_KEYS;
	}
	const rowKeys = new Map<string, string>(pending.map(tempMessage => [tempMessage.id, getUploadAttemptKey(tempMessage)]));
	if (attemptKeysByFileId.size) {
		messages.forEach(message => {
			const attemptKey = getSentFileIds(message)
				.map(fileId => attemptKeysByFileId.get(fileId))
				.find(Boolean);
			if (attemptKey) {
				rowKeys.set(message.id, attemptKey);
			}
		});
	}
	return rowKeys;
};

export const useRowKeys = (pendingMessages: IPendingMessages, messages: TAnyMessageModel[]) => {
	const [attemptKeysByFileId, setAttemptKeysByFileId] = useState<ReadonlyMap<string, string>>(NO_KEYS);
	const newAttemptKeys = findNewAttemptKeys(pendingMessages, messages, attemptKeysByFileId);
	if (newAttemptKeys.length) {
		setAttemptKeysByFileId(new Map([...attemptKeysByFileId, ...newAttemptKeys]));
	}
	const rowKeys = useMemo(
		() => mapMessagesToRowKeys(pendingMessages, messages, attemptKeysByFileId),
		[pendingMessages, messages, attemptKeysByFileId]
	);
	const getRowKey = useCallback((messageId: string) => rowKeys.get(messageId) ?? messageId, [rowKeys]);
	const keyExtractor = useCallback((message: TAnyMessageModel) => getRowKey(message.id), [getRowKey]);
	return { keyExtractor, getRowKey };
};
