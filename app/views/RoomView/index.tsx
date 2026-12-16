import { useEffect, useState } from 'react';

import database from '~/lib/database';
import { type IRoomViewProps } from './definitions';
import { RoomViewContent } from './components/RoomViewContent/RoomViewContent';
import { RoomViewHeader } from './components/RoomViewHeader/RoomViewHeader';
import { parseRoomRoute } from './services/parseRoomRoute';
import { createRoomStore, observeRoom } from './stores/RoomStore';
import { type RoomStore } from './definitions';

const RoomView = ({ route, navigation }: IRoomViewProps) => {
	const [mountedRouteParams] = useState(() => parseRoomRoute(route.params));
	const { rid, t, tmid, name, initialRoom, roomUserId } = mountedRouteParams;

	const [subscription] = useState(() => {
		if (!rid) return undefined;
		const cached = database.active.get('subscriptions')._cache.get(rid);
		return cached?.rid === rid ? cached : undefined;
	});
	const [roomStore] = useState<RoomStore>(() => createRoomStore({ rid, initialRoom: subscription ?? initialRoom, roomUserId }));
	const [ready, setReady] = useState(!!subscription);
	useEffect(() => observeRoom(rid, roomStore, () => setReady(true)), [rid, roomStore]);

	return (
		<>
			<RoomViewHeader rid={rid} tmid={tmid} name={name} roomStore={roomStore} />
			<RoomViewContent route={route} navigation={navigation} rid={rid} t={t} tmid={tmid} roomStore={roomStore} ready={ready} />
		</>
	);
};

export default RoomView;
