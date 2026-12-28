import { type TSubscriptionModel } from '~/definitions/ISubscription';

export const getUnreadAnchor = (room: TSubscriptionModel) => (room.alert || room.unread || room.userMentions ? room.ls : null);
