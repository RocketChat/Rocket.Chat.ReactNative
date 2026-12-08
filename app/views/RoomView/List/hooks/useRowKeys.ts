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

interface IUploadAttempt {
	tempMessageId: string;
	rowKey: string;
}

const NO_KEYS = new Map<string, string>();
const NO_ATTEMPTS = new Map<string, IUploadAttempt>();

const getUploadAttemptKey = (tempMessage: TAnyMessageModel) => `${tempMessage.id}@${tsToMs(tempMessage.ts)}`;

const toUploadAttempt = (tempMessage: TAnyMessageModel): IUploadAttempt => ({
	tempMessageId: tempMessage.id,
	rowKey: getUploadAttemptKey(tempMessage)
});

const findNewAttempts = (
	pendingMessages: IPendingMessages,
	messages: TAnyMessageModel[],
	attemptsByFileId: ReadonlyMap<string, IUploadAttempt>
): [fileId: string, attempt: IUploadAttempt][] => {
	const newAttempts = listPendingMessages(pendingMessages).flatMap(tempMessage => {
		const fileId = getUploadedFileId(tempMessage);
		return fileId && !attemptsByFileId.has(fileId) ? [[fileId, toUploadAttempt(tempMessage)] as [string, IUploadAttempt]] : [];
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
	attemptsByFileId: ReadonlyMap<string, IUploadAttempt>
): ReadonlyMap<string, string> => {
	const pending = listPendingMessages(pendingMessages);
	if (!pending.length && !attemptsByFileId.size) {
		return NO_KEYS;
	}
	const rowKeys = new Map<string, string>(pending.map(tempMessage => [tempMessage.id, getUploadAttemptKey(tempMessage)]));
	if (attemptsByFileId.size) {
		const assignedRowKeys = new Set<string>();
		[...messages].reverse().forEach(message => {
			const attempt = getSentFileIds(message)
				.map(fileId => attemptsByFileId.get(fileId))
				.find(Boolean);
			if (attempt && !assignedRowKeys.has(attempt.rowKey)) {
				assignedRowKeys.add(attempt.rowKey);
				rowKeys.set(message.id, attempt.rowKey);
				if (!rowKeys.has(attempt.tempMessageId)) {
					rowKeys.set(attempt.tempMessageId, attempt.rowKey);
				}
			}
		});
	}
	return rowKeys;
};

export const useRowKeys = (pendingMessages: IPendingMessages, messages: TAnyMessageModel[]) => {
	const [attemptsByFileId, setAttemptsByFileId] = useState<ReadonlyMap<string, IUploadAttempt>>(NO_ATTEMPTS);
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
