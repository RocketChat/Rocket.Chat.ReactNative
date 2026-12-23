import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { getSubscriptionByRoomId } from '../database/services/Subscription';

export const isLocationShareableRoom = (subscription: TSubscriptionModel | null | undefined): boolean =>
	!!subscription && !subscription.encrypted && !subscription.federated;

export const canShareLocationInRoom = async (rid: string): Promise<boolean> =>
	isLocationShareableRoom(await getSubscriptionByRoomId(rid));
