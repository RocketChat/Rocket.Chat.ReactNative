import { Q } from '@nozbe/watermelondb';
import { firstValueFrom, merge, timer } from 'rxjs';
import { filter, map } from 'rxjs/operators';

import database from '~/lib/database';

const SENT_MESSAGE_WAIT_MS = 5000;

const observeStored = (messageId: string) =>
	merge(
		...(['messages', 'thread_messages'] as const).map(table =>
			database.active.get(table).query(Q.where('id', messageId)).observeCount(false)
		)
	).pipe(filter(count => count > 0));

export const waitForSentMessage = async (messageId: string | undefined): Promise<void> => {
	if (!messageId) {
		return;
	}
	await firstValueFrom(merge(observeStored(messageId), timer(SENT_MESSAGE_WAIT_MS)).pipe(map(() => undefined)));
};
