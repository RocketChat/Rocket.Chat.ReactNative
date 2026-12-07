import { useCallback, useMemo, useState } from 'react';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { getSentFileIds, getUploadedFileId, type IPendingMessages } from '../mergePendingMessages';

type TFileIdEntry = [fileId: string, tempMessageId: string];

const NO_ROW_KEYS = new Map<string, string>();

const findNewUploadEntries = (pendingMessages: IPendingMessages, tempIdsByFileId: ReadonlyMap<string, string>): TFileIdEntry[] =>
	[...pendingMessages.sending, ...pendingMessages.failed].flatMap(message => {
		const fileId = getUploadedFileId(message);
		return fileId && tempIdsByFileId.get(fileId) !== message.id ? [[fileId, message.id] as TFileIdEntry] : [];
	});

const mapSentMessagesToTempIds = (
	messages: TAnyMessageModel[],
	tempIdsByFileId: ReadonlyMap<string, string>
): ReadonlyMap<string, string> => {
	if (!tempIdsByFileId.size) {
		return NO_ROW_KEYS;
	}
	const rowKeys = new Map<string, string>();
	messages.forEach(message => {
		const tempId = getSentFileIds(message)
			.map(fileId => tempIdsByFileId.get(fileId))
			.find(Boolean);
		if (tempId) {
			rowKeys.set(message.id, tempId);
		}
	});
	return rowKeys;
};

export const useRowKeyExtractor = (pendingMessages: IPendingMessages, messages: TAnyMessageModel[]) => {
	const [tempIdsByFileId, setTempIdsByFileId] = useState<ReadonlyMap<string, string>>(NO_ROW_KEYS);
	const newEntries = findNewUploadEntries(pendingMessages, tempIdsByFileId);
	if (newEntries.length) {
		setTempIdsByFileId(new Map([...tempIdsByFileId, ...newEntries]));
	}
	const rowKeys = useMemo(() => mapSentMessagesToTempIds(messages, tempIdsByFileId), [messages, tempIdsByFileId]);
	return useCallback((message: TAnyMessageModel) => rowKeys.get(message.id) ?? message.id, [rowKeys]);
};
