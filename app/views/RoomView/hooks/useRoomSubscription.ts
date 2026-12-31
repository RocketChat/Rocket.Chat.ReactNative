import { useEffect, useState } from 'react';

import { useAppSelector } from '~/lib/hooks/useAppSelector';
import log from '~/lib/methods/helpers/log';
import RoomClass from '~/lib/methods/subscriptions/room';
import sdk from '~/lib/services/sdk';

const safeSubscribe = (sub: RoomClass) => {
	try {
		sub.subscribe?.();
	} catch (e) {
		log(e);
	}
};

export function useRoomSubscription(rid: string | undefined, tmid: string | undefined): void {
	const isLoggedIn = useAppSelector(state => state.login.isAuthenticated) && !!sdk.currentLogin;
	const [hasLoggedIn, setHasLoggedIn] = useState(isLoggedIn);
	const [sub] = useState(() => (rid && !tmid ? new RoomClass(rid) : undefined));

	if (isLoggedIn && !hasLoggedIn) {
		setHasLoggedIn(true);
	}

	useEffect(() => {
		if (!sub || !hasLoggedIn) {
			return;
		}
		const immediate = setImmediate(() => safeSubscribe(sub));
		return () => {
			clearImmediate(immediate);
			sub.unsubscribe?.();
		};
	}, [sub, hasLoggedIn]);
}
