import { useCallback, useMemo, useState } from 'react';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { tsToMs } from '~/lib/dayjs';
import {
	collectSentFileIds,
	getSentFileIds,
	getUploadedFileId,
	type IPendingMessages,
	listPendingMessages
} from '../mergePendingMessages';

const NO_KEYS = new Map<string, string>();
const NO_ATTEMPTS = new Map<string, string>();

const getUploadAttemptKey = (tempMessage: TAnyMessageModel) => `${tempMessage.id}@${tsToMs(tempMessage.ts)}`;

const findNewAttempts = (
	pendingMessages: IPendingMessages,
	messages: TAnyMessageModel[],
	attemptsByFileId: ReadonlyMap<string, string>
): [fileId: string, rowKey: string][] => {
	const newAttempts = listPendingMessages(pendingMessages).flatMap(tempMessage => {
		const fileId = getUploadedFileId(tempMessage);
		return fileId && !attemptsByFileId.has(fileId) ? [[fileId, getUploadAttemptKey(tempMessage)] as [string, string]] : [];
	});
	if (!newAttempts.length) {
		return newAttempts;
	}
	const alreadySentFileIds = collectSentFileIds(messages);
	return newAttempts.filter(([fileId]) => !alreadySentFileIds.has(fileId));
};

const mapMessagesToRowKeys = (
	pendingMessages: IPendingMessages,
	messages: TAnyMessageModel[],
	attemptsByFileId: ReadonlyMap<string, string>
): ReadonlyMap<string, string> => {
	const pending = listPendingMessages(pendingMessages);
	if (!pending.length && !attemptsByFileId.size) {
		return NO_KEYS;
	}
	const rowKeys = new Map<string, string>(pending.map(tempMessage => [tempMessage.id, getUploadAttemptKey(tempMessage)]));
	if (attemptsByFileId.size) {
		messages.forEach(message => {
			const rowKey = getSentFileIds(message)
				.map(fileId => attemptsByFileId.get(fileId))
				.find(Boolean);
			if (rowKey) {
				rowKeys.set(message.id, rowKey);
			}
		});
	}
	return rowKeys;
};

export const useRowKeys = (pendingMessages: IPendingMessages, messages: TAnyMessageModel[]) => {
	const [attemptsByFileId, setAttemptsByFileId] = useState<ReadonlyMap<string, string>>(NO_ATTEMPTS);
	const newAttempts = findNewAttempts(pendingMessages, messages, attemptsByFileId);
	if (newAttempts.length) {
		setAttemptsByFileId(new Map([...attemptsByFileId, ...newAttempts]));
	}
	const rowKeys = useMemo(
		() => mapMessagesToRowKeys(pendingMessages, messages, attemptsByFileId),
		[pendingMessages, messages, attemptsByFileId]
	);
	const getRowKey = useCallback((messageId: string) => rowKeys.get(messageId) ?? messageId, [rowKeys]);
	const keyExtractor = useCallback((message: TAnyMessageModel) => getRowKey(message.id), [getRowKey]);
	return { keyExtractor, getRowKey };
};
