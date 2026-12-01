import { useCallback, useRef, useSyncExternalStore } from 'react';
import { skip } from 'rxjs';

import { type IRoomItemContainerProps } from '../interfaces';

export type TRoomItem = IRoomItemContainerProps['item'];

export const takeRoomSnapshot = (item: TRoomItem): TRoomItem => item.asPlain?.() ?? item;

export const subscribeToRoomChanges = (item: TRoomItem, onChange: () => void) => {
	const subscription = item.observe?.().pipe(skip(1)).subscribe(onChange);
	return () => subscription?.unsubscribe();
};

export const useRoomSnapshot = (item: TRoomItem): TRoomItem => {
	const cache = useRef<{ source: TRoomItem; room: TRoomItem } | null>(null);

	const getSnapshot = () => {
		if (!cache.current || cache.current.source !== item) {
			cache.current = { source: item, room: takeRoomSnapshot(item) };
		}
		return cache.current.room;
	};

	const subscribe = useCallback(
		(onStoreChange: () => void) =>
			subscribeToRoomChanges(item, () => {
				cache.current = { source: item, room: takeRoomSnapshot(item) };
				onStoreChange();
			}),
		[item]
	);

	return useSyncExternalStore(subscribe, getSnapshot);
};
