import sdk from '../services/sdk';

export async function getRooms(updatedSince?: Date | null) {
	const params = updatedSince ? { updatedSince: updatedSince.toISOString() } : undefined;
	const [subscriptions, rooms] = await Promise.all([sdk.get('subscriptions.get', params), sdk.get('rooms.get', params)]);
	if (!('update' in subscriptions)) {
		throw subscriptions;
	}
	if (!('update' in rooms)) {
		throw rooms;
	}
	return [subscriptions, rooms] as const;
}
