import { fromSubscription, useRoomStore } from '~/views/RoomView/stores/RoomStoreContext';
import { useRoomScreen } from '~/views/RoomView/stores/RoomScreenContext';
import { QUERY_SIZE } from '../constants';

export const useIsFirstPagePending = (localWindowSize: number) => {
	const { ready, loading } = useRoomScreen();
	const hasLoadedBefore = useRoomStore(fromSubscription(room => !!room.lastOpen, true));
	if (!ready) {
		return localWindowSize < QUERY_SIZE;
	}
	return loading && !hasLoadedBefore;
};
