import { useCallback, useRef, useSyncExternalStore } from 'react';

import { type SubscriptionType } from '~/definitions/ISubscription';
import { subscribeToRoomChanges, type TRoomItem } from './useRoomSnapshot';

export interface IRoomSwipeState {
	rid: string;
	type: SubscriptionType;
	favorite: boolean;
	isRead: boolean;
}

const isSameSwipeState = (previous: IRoomSwipeState, next: IRoomSwipeState) =>
	previous.rid === next.rid &&
	previous.type === next.type &&
	previous.favorite === next.favorite &&
	previous.isRead === next.isRead;

export const useRoomSwipeState = (item: TRoomItem, getIsRead: (room: TRoomItem) => boolean): IRoomSwipeState => {
	const cache = useRef<{ source: TRoomItem; swipeState: IRoomSwipeState } | null>(null);

	const getSnapshot = () => {
		const swipeState = { rid: item.rid, type: item.t, favorite: !!item.f, isRead: getIsRead(item) };
		const cached = cache.current;
		if (cached && cached.source === item && isSameSwipeState(cached.swipeState, swipeState)) {
			return cached.swipeState;
		}
		cache.current = { source: item, swipeState };
		return swipeState;
	};

	const subscribe = useCallback((onStoreChange: () => void) => subscribeToRoomChanges(item, onStoreChange), [item]);

	return useSyncExternalStore(subscribe, getSnapshot);
};
