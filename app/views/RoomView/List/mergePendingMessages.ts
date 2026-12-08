import { type TAnyMessageModel } from '~/definitions/IMessage';
import { tsToMs } from '~/lib/dayjs';

export interface IPendingMessages {
	sending: TAnyMessageModel[];
	failed: TAnyMessageModel[];
}

export const newestFirst = (a: TAnyMessageModel, b: TAnyMessageModel): number => tsToMs(b.ts) - tsToMs(a.ts);

const isNewerOrSame = (message: TAnyMessageModel, row: TAnyMessageModel) => tsToMs(message.ts) >= tsToMs(row.ts);

const isWithinWindow = (rows: TAnyMessageModel[]) => {
	const oldestRow = rows[rows.length - 1];
	return (message: TAnyMessageModel) => !oldestRow || isNewerOrSame(message, oldestRow);
};

const mergeByTs = (failed: TAnyMessageModel[], rows: TAnyMessageModel[]): TAnyMessageModel[] => {
	const visibleFailed = failed.filter(isWithinWindow(rows));
	if (!visibleFailed.length) {
		return rows;
	}
	const merged: TAnyMessageModel[] = [];
	let failedIndex = 0;
	rows.forEach(row => {
		while (failedIndex < visibleFailed.length && isNewerOrSame(visibleFailed[failedIndex], row)) {
			merged.push(visibleFailed[failedIndex]);
			failedIndex += 1;
		}
		merged.push(row);
	});
	return [...merged, ...visibleFailed.slice(failedIndex)];
};

const UPLOADED_FILE_ID = /\/file-upload\/([^/]+)\//;

export const getUploadedFileId = (message: TAnyMessageModel): string | undefined => message.file?._id;

export const getSentFileIds = (message: TAnyMessageModel): string[] =>
	(message.attachments ?? []).flatMap(({ title_link, image_url, video_url, audio_url }) =>
		[title_link, image_url, video_url, audio_url].flatMap(url => url?.match(UPLOADED_FILE_ID)?.[1] ?? [])
	);

export const collectSentFileIds = (rows: TAnyMessageModel[]): Set<string> => new Set(rows.flatMap(getSentFileIds));

export const listPendingMessages = ({ sending, failed }: IPendingMessages): TAnyMessageModel[] => [...sending, ...failed];

const withoutSent = (pendingMessages: IPendingMessages, rows: TAnyMessageModel[]): IPendingMessages => {
	const { sending, failed } = pendingMessages;
	if (!listPendingMessages(pendingMessages).some(getUploadedFileId)) {
		return { sending, failed };
	}
	const sentFileIds = collectSentFileIds(rows);
	const isUnsent = (message: TAnyMessageModel) => {
		const fileId = getUploadedFileId(message);
		return !fileId || !sentFileIds.has(fileId);
	};
	return { sending: sending.filter(isUnsent), failed: failed.filter(isUnsent) };
};

export const mergePendingMessages = (pendingMessages: IPendingMessages, rows: TAnyMessageModel[]): TAnyMessageModel[] => {
	const { sending, failed } = withoutSent(pendingMessages, rows);
	const withFailed = mergeByTs(failed, rows);
	return sending.length ? [...sending, ...withFailed] : withFailed;
};
