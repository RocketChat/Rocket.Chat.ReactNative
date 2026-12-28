import { type Model } from '@nozbe/watermelondb';

import database from '../database';
import { type TAppDatabase } from '../database/interfaces';
import log from './helpers/log';
import normalizeMessage from './helpers/normalizeMessage';
import type { IMessage, TMessageModel } from '~/definitions/IMessage';
import type { TThreadMessageModel } from '~/definitions/IThreadMessage';
import { getSingleMessage } from '../services/restApi';
import sdk from '../services/sdk';
import { isLoginReady } from '../services/waitForLoginReady';
import { store } from '../store/auxStore';
import { E2E_MESSAGE_TYPE } from '../constants/keys';
import { messagesStatus } from '../constants/messagesStatus';

const DEFAULT_RATE_LIMIT_RESET_SECONDS = 60;
const ANSWER_DEADLINE_MS = 60_000;

export interface IDeliverySession {
	db: TAppDatabase;
	host: string | null;
	userId: string | undefined;
}

export type TMessageDelivery =
	| { outcome: 'sent'; message?: IMessage }
	| { outcome: 'refused' | 'unanswered' | 'unconfirmed' | 'not-attempted' | 'held' }
	| { outcome: 'rate-limited'; retryAfterMs: number };

const sendsInFlight = new Map<string, Promise<unknown>>();

export const isSendInFlight = (messageId: string) => sendsInFlight.has(messageId);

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

export const settleInTime = <T>(answer: Promise<T>, fallback: T, onLateAnswer?: (answer: T) => void): Promise<T> => {
	let deadline: ReturnType<typeof setTimeout>;
	const noAnswer = new Promise<T>(resolve => {
		deadline = setTimeout(() => {
			resolve(fallback);
			if (onLateAnswer) {
				answer.then(onLateAnswer);
			}
		}, ANSWER_DEADLINE_MS);
	});
	return Promise.race([answer, noAnswer]).finally(() => clearTimeout(deadline));
};

export const getCurrentUserId = (): string | undefined => store.getState().login.user?.id;

export const getDeliverySession = (): IDeliverySession => ({ db: database.active, host: sdk.host, userId: getCurrentUserId() });

const isSameUser = ({ userId }: IDeliverySession) => getCurrentUserId() === userId;

const isCurrentWorkspace = ({ host }: IDeliverySession) => sdk.host === host;

const getSessionDatabase = (session: IDeliverySession) => (isCurrentWorkspace(session) ? database.active : session.db);

const getRateLimitResetMs = (reason: unknown) => {
	const [, seconds] = /wait (\d+) seconds/i.exec(String(reason)) ?? [];
	return Number(seconds ?? DEFAULT_RATE_LIMIT_RESET_SECONDS) * 1000;
};

const getFailedDelivery = (error: any, wasLoggedIn: boolean): TMessageDelivery => {
	const status = error?.status;
	if (typeof status !== 'number' || status >= 500 || (status === 401 && !wasLoggedIn)) {
		return { outcome: 'unanswered' };
	}
	if (status === 429) {
		return { outcome: 'rate-limited', retryAfterMs: getRateLimitResetMs(error.data?.error) };
	}
	return { outcome: 'refused' };
};

const requestDelivery = (
	request: () => Promise<{ success: boolean; message?: IMessage }>,
	onLateAnswer?: (delivery: TMessageDelivery) => void
): Promise<TMessageDelivery> => {
	const wasLoggedIn = !!sdk.currentLogin;
	const ask = async (): Promise<TMessageDelivery> => {
		try {
			const { success, message } = await request();
			return success ? { outcome: 'sent', message } : { outcome: 'refused' };
		} catch (e) {
			return getFailedDelivery(e, wasLoggedIn);
		}
	};
	return settleInTime<TMessageDelivery>(ask(), { outcome: 'unanswered' }, onLateAnswer);
};

const confirmRefusal = async (messageId: string): Promise<TMessageDelivery> => {
	const confirmation = await requestDelivery(() => getSingleMessage(messageId));
	return confirmation.outcome === 'unanswered' ? { outcome: 'unconfirmed' } : confirmation;
};

export const deliverMessage = async ({
	message,
	session,
	isAutomatic = false
}: {
	message: IMessage;
	session: IDeliverySession;
	isAutomatic?: boolean;
}): Promise<TMessageDelivery> => {
	if (!isCurrentWorkspace(session) || !isSameUser(session) || (isAutomatic && !isLoginReady())) {
		return { outcome: 'not-attempted' };
	}
	const saveLateDelivery = (delivery: TMessageDelivery) => {
		if (delivery.outcome === 'sent') {
			saveDelivery({ messageId: message._id, session, delivery });
		}
	};
	// @ts-ignore
	const delivery = await requestDelivery(() => sdk.post('chat.sendMessage', { message }), saveLateDelivery);
	if (delivery.outcome !== 'refused') {
		return delivery;
	}
	return isCurrentWorkspace(session) ? confirmRefusal(message._id) : { outcome: 'unconfirmed' };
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

type TMessageTable = 'messages' | 'thread_messages';

export interface IStoredMessage {
	table: TMessageTable;
	message: IMessage;
	status: number | null | undefined;
	isEncrypted: boolean;
	authorId: string | undefined;
	isWaiting: boolean;
}

const findCopies = async (db: TAppDatabase, messageId: string) => ({
	roomCopy: await findRecord<TMessageModel>(db.get('messages').find(messageId)),
	threadCopy: await findRecord<TThreadMessageModel>(db.get('thread_messages').find(messageId))
});

export const findStoredMessage = async ({ db }: IDeliverySession, messageId: string): Promise<IStoredMessage | null> => {
	const { roomCopy, threadCopy } = await findCopies(db, messageId);
	const copy = roomCopy ?? threadCopy;
	if (!copy) {
		return null;
	}
	const tmid = roomCopy ? roomCopy.tmid : threadCopy?.rid;
	const message = {
		_id: messageId,
		rid: copy.subscription?.id ?? '',
		msg: copy.msg,
		...(tmid && { tmid }),
		...(tmid && roomCopy?.tshow && { tshow: true })
	} as IMessage;
	return {
		table: roomCopy ? 'messages' : 'thread_messages',
		message,
		status: copy.status,
		isEncrypted: copy.t === E2E_MESSAGE_TYPE,
		authorId: copy.u?._id,
		isWaiting: !!roomCopy?.resendOnReconnect
	};
};

const saveStatus = ({
	messageId,
	session,
	status,
	resendOnReconnect,
	serverMessage = null
}: {
	messageId: string;
	session: IDeliverySession;
	status: number;
	resendOnReconnect: boolean;
	serverMessage?: IMessage | null;
}): Promise<TMessageTable[]> => {
	const db = getSessionDatabase(session);
	return db.write(async () => {
		const { roomCopy, threadCopy } = await findCopies(db, messageId);
		const updates: Model[] = [];
		const unsentIn: TMessageTable[] = [];
		if (roomCopy) {
			if (roomCopy.status !== messagesStatus.SENT) {
				unsentIn.push('messages');
			}
			updates.push(
				roomCopy.prepareUpdate(m => {
					applySendResult(m, status, serverMessage);
					m.resendOnReconnect = resendOnReconnect && m.status !== messagesStatus.SENT;
				})
			);
		}
		if (threadCopy) {
			if (threadCopy.status !== messagesStatus.SENT) {
				unsentIn.push('thread_messages');
			}
			updates.push(threadCopy.prepareUpdate(m => applySendResult(m, status, serverMessage)));
		}
		await db.batch(updates);
		return unsentIn;
	});
};

export const markAsSending = (messageId: string, session: IDeliverySession) =>
	saveStatus({ messageId, session, status: messagesStatus.TEMP, resendOnReconnect: true });

const shouldResendOnReconnect = (
	{ outcome }: TMessageDelivery,
	{ isAutomatic, wasWaiting }: { isAutomatic: boolean; wasWaiting: boolean }
) => {
	switch (outcome) {
		case 'not-attempted':
		case 'unconfirmed':
			return true;
		case 'unanswered':
			return !isAutomatic;
		case 'held':
		case 'rate-limited':
			return wasWaiting;
		default:
			return false;
	}
};

export const saveDelivery = async ({
	messageId,
	session,
	delivery,
	isAutomatic = false,
	wasWaiting = false
}: {
	messageId: string;
	session: IDeliverySession;
	delivery: TMessageDelivery;
	isAutomatic?: boolean;
	wasWaiting?: boolean;
}) => {
	const isSent = delivery.outcome === 'sent';
	try {
		await saveStatus({
			messageId,
			session,
			status: isSent ? messagesStatus.SENT : messagesStatus.ERROR,
			resendOnReconnect: shouldResendOnReconnect(delivery, { isAutomatic, wasWaiting }),
			serverMessage: isSent ? (normalizeMessage(delivery.message) as IMessage | null) : null
		});
	} catch (e) {
		log(e);
	}
};
