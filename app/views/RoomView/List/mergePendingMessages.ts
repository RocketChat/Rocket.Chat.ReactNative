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

export const mergePendingMessages = ({ sending, failed }: IPendingMessages, rows: TAnyMessageModel[]): TAnyMessageModel[] => {
	const withFailed = mergeByTs(failed, rows);
	return sending.length ? [...sending, ...withFailed] : withFailed;
};
