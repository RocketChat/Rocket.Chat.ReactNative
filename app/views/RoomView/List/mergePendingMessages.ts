import { type TAnyMessageModel } from '~/definitions/IMessage';
import { tsToMs } from '~/lib/dayjs';

const isNewerOrSame = (pending: TAnyMessageModel, row: TAnyMessageModel) => tsToMs(pending.ts) >= tsToMs(row.ts);

export const mergePendingMessages = (pending: TAnyMessageModel[], rows: TAnyMessageModel[]): TAnyMessageModel[] => {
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
		merged.push(...pending.slice(pendingIndex));
	}
	return merged;
};
