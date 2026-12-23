import { type Model } from '@nozbe/watermelondb';

import database from '../database';
import { type TAppDatabase } from '../database/interfaces';
import log from './helpers/log';
import normalizeMessage from './helpers/normalizeMessage';
import type { IMessage, TMessageModel } from '~/definitions/IMessage';
import type { TThreadMessageModel } from '~/definitions/IThreadMessage';
import sdk from '../services/sdk';
import { E2E_MESSAGE_TYPE } from '../constants/keys';
import { messagesStatus } from '../constants/messagesStatus';

const DEFAULT_RATE_LIMIT_RESET_SECONDS = 60;

export interface IDeliverySession {
	db: TAppDatabase;
	host: string | null;
}

export type TMessageDelivery =
	| { outcome: 'sent'; message?: IMessage }
	| { outcome: 'refused' | 'unanswered' | 'not-attempted' }
	| { outcome: 'rate-limited'; retryAfterMs: number };

const sendsInFlight = new Map<string, Promise<unknown>>();

export const isSendInFlight = (messageId: string) => sendsInFlight.has(messageId);

export const hasSendsInFlight = () => sendsInFlight.size > 0;

export const waitForSendsInFlight = () => Promise.allSettled([...sendsInFlight.values()]);

export const trackSend = async <T>(messageId: string, send: () => Promise<T>): Promise<T> => {
	const sending = send();
	sendsInFlight.set(messageId, sending);
	try {
		return await sending;
	} finally {
		sendsInFlight.delete(messageId);
	}
};

export const getDeliverySession = (): IDeliverySession => ({ db: database.active, host: sdk.host });

const isCurrentWorkspace = ({ host }: IDeliverySession) => sdk.host === host;

const getSessionDatabase = (session: IDeliverySession) => (isCurrentWorkspace(session) ? database.active : session.db);

const getRateLimitResetMs = (reason: unknown) => {
	const [, seconds] = /wait (\d+) seconds/i.exec(String(reason)) ?? [];
	return Number(seconds ?? DEFAULT_RATE_LIMIT_RESET_SECONDS) * 1000;
};

const getFailedDelivery = (error: any, wasLoggedIn: boolean): TMessageDelivery => {
	const status = error?.status;
	if (typeof status !== 'number' || (status === 401 && !wasLoggedIn)) {
		return { outcome: 'unanswered' };
	}
	if (status === 429) {
		return { outcome: 'rate-limited', retryAfterMs: getRateLimitResetMs(error.data?.error) };
	}
	return { outcome: 'refused' };
};

export const deliverMessage = async (message: IMessage, session: IDeliverySession): Promise<TMessageDelivery> => {
	if (!isCurrentWorkspace(session)) {
		return { outcome: 'not-attempted' };
	}
	const wasLoggedIn = !!sdk.currentLogin;
	try {
		// @ts-ignore
		const result: { success: boolean; message?: IMessage } = await sdk.post('chat.sendMessage', { message });
		return result.success ? { outcome: 'sent', message: result.message } : { outcome: 'refused' };
	} catch (e) {
		return getFailedDelivery(e, wasLoggedIn);
	}
};

const applySendResult = (record: TMessageModel | TThreadMessageModel, status: number, message: IMessage | null) => {
	if (record.status === messagesStatus.SENT) {
		return;
	}
	record.status = status;
	if (!message) {
		return;
	}
	record.mentions = message.mentions;
	record.channels = message.channels;
	if (message.t === E2E_MESSAGE_TYPE) {
		return;
	}
	record.attachments = message.attachments;
	record.urls = message.urls;
	record.md = message.md;
};

const findRecord = async <T>(find: Promise<T>): Promise<T | null> => {
	try {
		return await find;
	} catch {
		return null;
	}
};

export const findStoredMessage = ({ db }: IDeliverySession, messageId: string): Promise<TMessageModel | null> =>
	findRecord(db.get('messages').find(messageId));

const updateMessageCopies = async ({
	messageId,
	session,
	updateCopy,
	updateMessage
}: {
	messageId: string;
	session: IDeliverySession;
	updateCopy: (record: TMessageModel | TThreadMessageModel) => void;
	updateMessage?: (record: TMessageModel) => void;
}) => {
	const db = getSessionDatabase(session);
	await db.write(async () => {
		const message = await findRecord(db.get('messages').find(messageId));
		const threadMessage = await findRecord(db.get('thread_messages').find(messageId));
		const updates: Model[] = [];
		if (message) {
			updates.push(
				message.prepareUpdate(m => {
					updateCopy(m);
					updateMessage?.(m);
				})
			);
		}
		if (threadMessage) {
			updates.push(threadMessage.prepareUpdate(updateCopy));
		}
		await db.batch(updates);
	});
};

export const markAsSending = ({ messageId, session }: { messageId: string; session: IDeliverySession }) =>
	updateMessageCopies({
		messageId,
		session,
		updateCopy: record => {
			if (record.status !== messagesStatus.SENT) {
				record.status = messagesStatus.TEMP;
			}
		},
		updateMessage: record => {
			record.resendOnReconnect = true;
		}
	});

const shouldResendOnReconnect = ({ outcome }: TMessageDelivery, isAutomatic: boolean) => {
	switch (outcome) {
		case 'not-attempted':
			return true;
		case 'unanswered':
			return !isAutomatic;
		case 'rate-limited':
			return isAutomatic;
		default:
			return false;
	}
};

export const saveDelivery = async ({
	messageId,
	session,
	delivery,
	isAutomatic = false
}: {
	messageId: string;
	session: IDeliverySession;
	delivery: TMessageDelivery;
	isAutomatic?: boolean;
}) => {
	const isSent = delivery.outcome === 'sent';
	const status = isSent ? messagesStatus.SENT : messagesStatus.ERROR;
	const serverMessage = isSent ? (normalizeMessage(delivery.message) as IMessage | null) : null;
	try {
		await updateMessageCopies({
			messageId,
			session,
			updateCopy: record => applySendResult(record, status, serverMessage),
			updateMessage: record => {
				record.resendOnReconnect = record.status !== messagesStatus.SENT && shouldResendOnReconnect(delivery, isAutomatic);
			}
		});
	} catch (e) {
		log(e);
	}
};
