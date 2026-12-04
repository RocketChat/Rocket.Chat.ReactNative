import { type TAnyMessageModel } from '~/definitions/IMessage';
import { tsToMs } from '~/lib/dayjs';

export interface IPendingMessages {
	sending: TAnyMessageModel[];
	failed: TAnyMessageModel[];
}

const isNewerOrSame = (pending: TAnyMessageModel, row: TAnyMessageModel) => tsToMs(pending.ts) >= tsToMs(row.ts);

const mergeByTs = (pending: TAnyMessageModel[], rows: TAnyMessageModel[]): TAnyMessageModel[] => {
	if (!pending.length) {
		return rows;
	}
	const merged: TAnyMessageModel[] = [];
	let pendingIndex = 0;
	rows.forEach(row => {
		while (pendingIndex < pending.length && isNewerOrSame(pending[pendingIndex], row)) {
			merged.push(pending[pendingIndex]);
			pendingIndex += 1;
		}
		merged.push(row);
	});
	if (!rows.length) {
		merged.push(...pending);
	}
	return merged;
};

export const mergePendingMessages = ({ sending, failed }: IPendingMessages, rows: TAnyMessageModel[]): TAnyMessageModel[] => {
	const withFailed = mergeByTs(failed, rows);
	return sending.length ? [...sending, ...withFailed] : withFailed;
};
