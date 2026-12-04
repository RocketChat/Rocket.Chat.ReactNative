import { type Database, Q } from '@nozbe/watermelondb';
import { firstValueFrom, merge, timer } from 'rxjs';
import { filter } from 'rxjs/operators';

const SENT_MESSAGE_WAIT_MS = 5000;

const observeStored = (db: Database, messageId: string) =>
	merge(
		...(['messages', 'thread_messages'] as const).map(table => db.get(table).query(Q.where('id', messageId)).observeCount(false))
	).pipe(filter(count => count > 0));

export const waitForSentMessage = async (db: Database, messageId: string | undefined): Promise<void> => {
	if (!messageId) {
		return;
	}
	await firstValueFrom(merge(observeStored(db, messageId), timer(SENT_MESSAGE_WAIT_MS)));
};
