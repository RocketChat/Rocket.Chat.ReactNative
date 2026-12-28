import { Q } from '@nozbe/watermelondb';

import database from '..';
import { SUBSCRIPTIONS_TABLE } from '../model/Subscription';
import { type IUserChannel } from '~/definitions/IMessage';
import { getMessageOrThreadMessageById } from './Message';
import { getThreadById } from './Thread';

const getMessageChannels = async (messageId: string): Promise<IUserChannel[]> => {
	const message = (await getMessageOrThreadMessageById(messageId)) ?? (await getThreadById(messageId));
	return message?.channels ?? [];
};

export const getDiscussionChannels = async (discussionNames: string[], messageId?: string): Promise<IUserChannel[]> => {
	const subscriptions = await database.active
		.get(SUBSCRIPTIONS_TABLE)
		.query(Q.where('name', Q.oneOf(discussionNames)), Q.where('prid', Q.notEq(null)))
		.fetch();
	const subscribedChannels = subscriptions.map(({ rid, name, fname }): IUserChannel => ({ _id: rid, name, fname }));
	const messageChannels = messageId ? await getMessageChannels(messageId) : [];
	return [...subscribedChannels, ...messageChannels.filter(({ name }) => discussionNames.includes(name))];
};
