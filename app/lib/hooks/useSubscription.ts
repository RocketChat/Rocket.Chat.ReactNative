import { useEffect, useState } from 'react';

import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { observeSubscriptionByRoomId } from '../database/services/Subscription';

type TObservedSubscription = { rid?: string; subscription?: TSubscriptionModel };

export const useSubscription = (rid?: string): TSubscriptionModel | undefined => {
	const [observed, setObserved] = useState<TObservedSubscription>({});

	useEffect(() => {
		if (!rid) {
			return;
		}
		const observer = observeSubscriptionByRoomId(rid).subscribe(subscription => {
			setObserved({ rid, subscription: subscription ?? undefined });
		});
		return () => observer.unsubscribe();
	}, [rid]);

	return observed.rid === rid ? observed.subscription : undefined;
};
