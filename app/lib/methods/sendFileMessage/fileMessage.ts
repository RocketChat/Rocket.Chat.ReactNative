import { type Database, Q } from '@nozbe/watermelondb';
import { firstValueFrom, merge, timer } from 'rxjs';
import { filter, map } from 'rxjs/operators';

const FILE_MESSAGE_WAIT_MS = 5000;
const MESSAGE_TABLES = ['messages', 'thread_messages'] as const;

export interface IFileMessageQuery {
	rid: string;
	fileId: string;
}

const queryFileMessages = (db: Database, table: (typeof MESSAGE_TABLES)[number], { rid, fileId }: IFileMessageQuery) =>
	db.get(table).query(Q.where('rid', rid), Q.where('attachments', Q.like(`%/file-upload/${Q.sanitizeLikeString(fileId)}/%`)));

export const hasFileMessage = async (db: Database, query: IFileMessageQuery): Promise<boolean> => {
	const counts = await Promise.all(MESSAGE_TABLES.map(table => queryFileMessages(db, table, query).fetchCount()));
	return counts.some(count => count > 0);
};

export const waitForFileMessage = (db: Database, rid: string, fileId: string | null | undefined): Promise<boolean> => {
	if (!fileId) {
		return Promise.resolve(false);
	}
	const stored = merge(...MESSAGE_TABLES.map(table => queryFileMessages(db, table, { rid, fileId }).observeCount(false))).pipe(
		filter(count => count > 0),
		map(() => true)
	);
	return firstValueFrom(merge(stored, timer(FILE_MESSAGE_WAIT_MS).pipe(map(() => false))));
};
