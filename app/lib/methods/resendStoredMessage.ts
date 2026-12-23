import { Q } from '@nozbe/watermelondb';

import database from '../database';
import { getSubscriptionByRoomId } from '../database/services/Subscription';
import { Encryption } from '../encryption';
import type { IMessage } from '~/definitions/IMessage';
import { isLoginReady } from '../services/waitForLoginReady';
import { store } from '../store/auxStore';
import { E2E_MESSAGE_TYPE } from '../constants/keys';
import { messagesStatus } from '../constants/messagesStatus';
import {
	deliverMessage,
	findStoredMessage,
	getCurrentUserId,
	getDeliverySession,
	isSendInFlight,
	markAsSending,
	saveDelivery,
	settleInTime,
	type TMessageDelivery,
	trackSend
} from './messageDelivery';

export const getMessageIdsToResend = async (): Promise<string[]> => {
	const messages = await database.active
		.get('messages')
		.query(Q.where('resend_on_reconnect', true), Q.sortBy('ts', Q.asc))
		.fetch();
	return messages.map(({ id }) => id);
};

const wouldExposeEncryptedMessage = async (message: IMessage, wasEncrypted: boolean) => {
	if (message.t === E2E_MESSAGE_TYPE) {
		return false;
	}
	if (wasEncrypted) {
		return true;
	}
	const subscription = await getSubscriptionByRoomId(message.rid);
	return !!subscription?.encrypted && store.getState().settings.E2E_Enable !== false;
};

const resend = async (messageId: string, isAutomatic: boolean): Promise<TMessageDelivery | null> => {
	const session = getDeliverySession();
	const stored = await findStoredMessage(session, messageId);
	if (!stored || (isAutomatic && !(stored.isWaiting && stored.authorId === getCurrentUserId()))) {
		return null;
	}
	const save = async (delivery: TMessageDelivery) => {
		await saveDelivery({ messageId, session, delivery, isAutomatic, wasWaiting: stored.isWaiting });
		return delivery;
	};
	if (stored.status === messagesStatus.SENT) {
		return save({ outcome: 'sent' });
	}

	const wasLoginReady = isLoginReady();
	const message = await settleInTime(Encryption.encryptMessage(stored.message), undefined);
	if (!message || (isAutomatic && (await wouldExposeEncryptedMessage(message, stored.isEncrypted)))) {
		return save({ outcome: wasLoginReady ? 'held' : 'not-attempted' });
	}

	const unsentIn = await markAsSending(messageId, session);
	return unsentIn.includes(stored.table) ? save(await deliverMessage({ message, session, isAutomatic })) : null;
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
