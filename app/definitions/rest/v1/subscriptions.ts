import type { IServerSubscription } from '~/definitions/ISubscription';

export type SubscriptionsEndpoints = {
	'subscriptions.get': {
		GET: (params: { updatedSince?: string }) => { update: IServerSubscription[]; remove: IServerSubscription[] };
	};
	'subscriptions.unread': {
		POST: (params: { firstUnreadMessage: { _id: string } } | { roomId: string }) => {};
	};
	'subscriptions.read': {
		POST: (params: { rid: string; readThreads?: boolean }) => {};
	};
};
