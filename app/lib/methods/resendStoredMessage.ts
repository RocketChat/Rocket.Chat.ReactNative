import { Q } from '@nozbe/watermelondb';

import database from '../database';
import { getSubscriptionByRoomId } from '../database/services/Subscription';
import { Encryption } from '../encryption';
import type { IMessage, TMessageModel } from '~/definitions/IMessage';
import { isLoginReady } from '../services/waitForLoginReady';
import { store } from '../store/auxStore';
import { E2E_MESSAGE_TYPE } from '../constants/keys';
import { messagesStatus } from '../constants/messagesStatus';
import getSingleMessage from './getSingleMessage';
import {
	deliverMessage,
	findStoredMessage,
	getDeliverySession,
	isSendInFlight,
	markAsSending,
	saveDelivery,
	type TMessageDelivery,
	trackSend
} from './messageDelivery';

export const getMessageIdsToResend = async (): Promise<string[]> => {
	const messages = await database.active
		.get('messages')
		.query(Q.where('resend_on_reconnect', true), Q.where('status', Q.notEq(messagesStatus.SENT)), Q.sortBy('ts', Q.asc))
		.fetch();
	return messages.map(({ id }) => id);
};

const buildMessageToSend = ({ id, subscription, msg, tmid, tshow }: TMessageModel) =>
	({
		_id: id,
		rid: subscription?.id ?? '',
		msg,
		...(tmid && { tmid }),
		...(tmid && tshow && { tshow })
	}) as IMessage;

const wouldExposeEncryptedMessage = async (message: IMessage, stored: TMessageModel) => {
	if (message.t === E2E_MESSAGE_TYPE) {
		return false;
	}
	if (stored.t === E2E_MESSAGE_TYPE) {
		return true;
	}
	const subscription = await getSubscriptionByRoomId(message.rid);
	return !!subscription?.encrypted && store.getState().settings.E2E_Enable !== false;
};

const confirmRefusal = async (messageId: string, delivery: TMessageDelivery): Promise<TMessageDelivery> => {
	if (delivery.outcome !== 'refused') {
		return delivery;
	}
	try {
		return { outcome: 'sent', message: await getSingleMessage(messageId) };
	} catch {
		return delivery;
	}
};

const resend = async (messageId: string, isAutomatic: boolean): Promise<TMessageDelivery | null> => {
	const session = getDeliverySession();
	const stored = await findStoredMessage(session, messageId);
	if (!stored || stored.status === messagesStatus.SENT || (isAutomatic && !stored.resendOnReconnect)) {
		return null;
	}

	const message = await Encryption.encryptMessage(buildMessageToSend(stored));
	if (isAutomatic && (!message || (await wouldExposeEncryptedMessage(message, stored)))) {
		return { outcome: 'not-attempted' };
	}
	if (!message) {
		const delivery: TMessageDelivery = { outcome: isLoginReady() ? 'refused' : 'not-attempted' };
		await saveDelivery({ messageId, session, delivery });
		return delivery;
	}

	await markAsSending({ messageId, session });
	const delivery = await confirmRefusal(messageId, await deliverMessage(message, session));
	await saveDelivery({ messageId, session, delivery, isAutomatic });
	return delivery;
};

export const resendStoredMessage = (
	messageId: string,
	{ isAutomatic = false }: { isAutomatic?: boolean } = {}
): Promise<TMessageDelivery | null> => {
	if (isSendInFlight(messageId)) {
		return Promise.resolve(null);
	}
	return trackSend(messageId, () => resend(messageId, isAutomatic));
};

export const resendStoredMessageAutomatically = (messageId: string) => resendStoredMessage(messageId, { isAutomatic: true });
