import { type Action } from 'redux';

import { MESSAGES } from './actionsTypes';
import { type IMessage } from '../definitions/IMessage';

type TReplyTarget = {
	id: string;
	u: Pick<IMessage['u'], 'username'>;
};

type IReplyBroadcast = Action & {
	message: TReplyTarget;
};

export function replyBroadcast(message: Pick<IMessage, 'id' | 'u'>): IReplyBroadcast {
	return {
		type: MESSAGES.REPLY_BROADCAST,
		message: { id: message.id, u: { username: message.u.username } }
	};
}
