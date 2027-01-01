import { type ILastMessage } from '~/definitions/IMessage';
import { compareServerVersion } from './helpers/compareServerVersion';
import updateMessages from './updateMessages';
import sdk from '../services/sdk';
import { store } from '../store/auxStore';
import { getSubscriptionByRoomId } from '../database/services/Subscription';
import log from './helpers/log';
import { snapshotServerTimestamps, type TServerTimestamps, updateLastOpen } from './updateLastOpen';
import { loadMessagesForRoom } from './loadMessagesForRoom';
import { isRoomType } from './roomTypeToApiType';

const count = 50;
const SINGLE_CALL_WINDOW = 72 * 60 * 60 * 1000;

const syncMessages = async ({ roomId, next, type }: { roomId: string; next: number; type: 'UPDATED' | 'DELETED' }) => {
	// @ts-ignore // this method dont have type
	const { result } = await sdk.get('chat.syncMessages', { roomId, next, count, type });
	return result;
};

const getCursorTime = (next: number | string): number => parseInt(String(next), 10);

const hasCursor = async (roomId: string): Promise<boolean> => !!(await getSubscriptionByRoomId(roomId))?.lastOpen;

const isRecent = (cursor: Date): boolean => Math.abs(Date.now() - cursor.getTime()) < SINGLE_CALL_WINDOW;

const syncMessagesInOneCall = async (roomId: string, cursor?: Date) => {
	// @ts-ignore // this method dont have type
	const { result } = await sdk.get('chat.syncMessages', { roomId, lastUpdate: cursor?.toISOString() });
	return result;
};

const getSyncMessagesFromCursor = async (
	roomId: string,
	cursor?: number,
	updatedNext?: number | null,
	deletedNext?: number | null
) => {
	let updatedPromise;
	let deletedPromise;

	if (cursor && !updatedNext && !deletedNext) {
		updatedPromise = syncMessages({ roomId, next: cursor, type: 'UPDATED' });
		deletedPromise = syncMessages({ roomId, next: cursor, type: 'DELETED' });
	}
	if (updatedNext) {
		updatedPromise = syncMessages({ roomId, next: updatedNext, type: 'UPDATED' });
	}
	if (deletedNext) {
		deletedPromise = syncMessages({ roomId, next: deletedNext, type: 'DELETED' });
	}

	const [updatedMessages, deletedMessages] = await Promise.all([updatedPromise, deletedPromise]);
	return {
		deleted: deletedMessages?.deleted ?? [],
		deletedNext: deletedMessages?.cursor.next,
		updated: updatedMessages?.updated ?? [],
		updatedNext: updatedMessages?.cursor.next
	};
};

async function load({
	rid: roomId,
	updatedNext,
	deletedNext
}: {
	rid: string;
	updatedNext?: number | null;
	deletedNext?: number | null;
}) {
	const sub = await getSubscriptionByRoomId(roomId);
	if (!sub) {
		return;
	}
	const cursor = sub.lastOpen;
	const isFirstPage = !updatedNext && !deletedNext;

	const { version: serverVersion } = store.getState().server;
	const supportsPaging = compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '7.1.0');
	const usesOneCall = !supportsPaging || (isFirstPage && !!cursor && isRecent(cursor));

	const result = usesOneCall
		? await syncMessagesInOneCall(roomId, cursor)
		: await getSyncMessagesFromCursor(roomId, cursor?.getTime(), updatedNext, deletedNext);
	return (await hasCursor(roomId)) ? result : undefined;
}

export async function loadMissedMessages(args: {
	rid: string;
	updatedNext?: number | null;
	deletedNext?: number | null;
	serverTimestamps?: TServerTimestamps;
}): Promise<void> {
	const isFirstPage = !args.updatedNext && !args.deletedNext;
	if (isFirstPage) {
		// A room whose history load fetched no messages has no cursor to sync from, and syncing is what
		// would write one. Load its history instead: it fetches the same gap and seeds the cursor.
		const sub = await getSubscriptionByRoomId(args.rid);
		if (sub && !sub.lastOpen && isRoomType(sub.t)) {
			return loadMessagesForRoom({ rid: args.rid, t: sub.t });
		}
	}

	const data = await load({
		rid: args.rid,
		updatedNext: args.updatedNext,
		deletedNext: args.deletedNext
	});
	if (data) {
		const {
			updated,
			updatedNext,
			deleted,
			deletedNext
		}: { updated: ILastMessage[]; deleted: ILastMessage[]; updatedNext: number | null; deletedNext: number | null } = data;

		const serverTimestamps = [...(args.serverTimestamps ?? []), ...snapshotServerTimestamps(updated)];

		// @ts-ignore // TODO: remove loaderItem obligatoriness
		await updateMessages({ rid: args.rid, update: updated, remove: deleted });

		const syncedUpdates = updatedNext ? [{ _updatedAt: new Date(getCursorTime(updatedNext)) }] : serverTimestamps;
		await updateLastOpen(args.rid, syncedUpdates, deletedNext ? getCursorTime(deletedNext) : undefined);

		if (deletedNext || updatedNext) {
			loadMissedMessages({
				rid: args.rid,
				updatedNext,
				deletedNext,
				serverTimestamps
			}).catch(log);
		}
	}
}
