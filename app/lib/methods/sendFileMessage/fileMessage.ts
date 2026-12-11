import { type Database, Q } from '@nozbe/watermelondb';
import { EMPTY, Observable, firstValueFrom, merge, timer } from 'rxjs';
import { distinctUntilChanged, filter, map, switchMap } from 'rxjs/operators';

import { store } from '~/lib/store/auxStore';

const FILE_MESSAGE_WAIT_MS = 5000;

interface IFileMessageQuery {
	rid: string;
	tmid?: string | null;
	fileId: string;
}

const queryFileMessagesIn = (db: Database, table: 'messages' | 'thread_messages', roomId: string, fileId: string) =>
	db.get(table).query(Q.where('rid', roomId), Q.where('attachments', Q.like(`%/file-upload/${Q.sanitizeLikeString(fileId)}/%`)));

const queryFileMessages = (db: Database, { rid, tmid, fileId }: IFileMessageQuery) => [
	queryFileMessagesIn(db, 'messages', rid, fileId),
	...(tmid ? [queryFileMessagesIn(db, 'thread_messages', tmid, fileId)] : [])
];

const observeConnected = () =>
	new Observable<boolean>(subscriber => {
		subscriber.next(store.getState().meteor.connected);
		return store.subscribe(() => subscriber.next(store.getState().meteor.connected));
	}).pipe(distinctUntilChanged());

const waitWhileConnected = (milliseconds: number) =>
	observeConnected().pipe(switchMap(connected => (connected ? timer(milliseconds) : EMPTY)));

export const hasFileMessage = async (db: Database, query: IFileMessageQuery): Promise<boolean> => {
	const counts = await Promise.all(queryFileMessages(db, query).map(fileMessages => fileMessages.fetchCount()));
	return counts.some(count => count > 0);
};

export const waitForFileMessage = (
	db: Database,
	{ rid, tmid, fileId }: { rid: string; tmid?: string | null; fileId: string | null | undefined }
): Promise<boolean> => {
	if (!fileId) {
		return Promise.resolve(false);
	}
	const stored = merge(
		...queryFileMessages(db, { rid, tmid, fileId }).map(fileMessages => fileMessages.observeCount(false))
	).pipe(
		filter(count => count > 0),
		map(() => true)
	);
	return firstValueFrom(merge(stored, waitWhileConnected(FILE_MESSAGE_WAIT_MS).pipe(map(() => false))));
};
