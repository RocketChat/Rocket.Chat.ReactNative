import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { type Model } from '@nozbe/watermelondb';

import log from './helpers/log';
import { random } from './helpers/random';
import { closeUnclosedCodeBlock } from './helpers/closeUnclosedCodeBlock';
import { Encryption } from '../encryption';
import type { E2EType, IMessage, MessageType, TMessageModel } from '~/definitions/IMessage';
import type { IUser } from '~/definitions/IUser';
import { isLoginReady } from '../services/waitForLoginReady';
import {
	deliverMessage,
	getDeliverySession,
	type IDeliverySession,
	isSameUser,
	saveDelivery,
	trackSend
} from './messageDelivery';
import { resendStoredMessage } from './resendStoredMessage';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '../constants/keys';
import { messagesStatus } from '../constants/messagesStatus';

export async function resendMessage({ id }: Pick<TMessageModel, 'id'>): Promise<void> {
	try {
		await resendStoredMessage(id);
	} catch (e) {
		log(e);
	}
}

type TMessageAuthor = Partial<Pick<IUser, 'id' | 'username' | 'name'>>;

export async function sendMessage(
	rid: string,
	text: string,
	tmid: string | undefined,
	user: TMessageAuthor,
	tshow?: boolean
): Promise<void> {
	const messageId = random(17);
	try {
		const session = getDeliverySession();
		const wasLoginReady = isLoginReady();
		const msg = closeUnclosedCodeBlock(text);
		const message = await Encryption.encryptMessage({
			_id: messageId,
			rid,
			msg,
			tmid,
			tshow
		} as IMessage);
		await trackSend(messageId, () =>
			storeAndDeliverMessage({ messageId, session, wasLoginReady, message, rid, msg, tmid, user, tshow })
		);
	} catch (e) {
		log(e);
	}
}

async function storeAndDeliverMessage({
	messageId,
	session,
	wasLoginReady,
	message,
	rid,
	msg,
	tmid,
	user,
	tshow
}: {
	messageId: string;
	session: IDeliverySession;
	wasLoginReady: boolean;
	message: IMessage | undefined;
	rid: string;
	msg: string;
	tmid: string | undefined;
	user: TMessageAuthor;
	tshow?: boolean;
}): Promise<void> {
	try {
		const { db } = session;
		const subsCollection = db.get('subscriptions');
		const msgCollection = db.get('messages');
		const threadCollection = db.get('threads');
		const threadMessagesCollection = db.get('thread_messages');

		const messageDate = new Date();
		const status = message ? messagesStatus.TEMP : messagesStatus.ERROR;
		const resendOnReconnect = isSameUser(session) && (!!message || !wasLoginReady);
		const type = message ? (message.t as MessageType) : E2E_MESSAGE_TYPE;

		try {
			await db.write(async () => {
				const batch: Model[] = [];
				let tMessageRecord: TMessageModel | undefined;

				// If it's replying to a thread
				if (tmid) {
					try {
						// Find thread message header in Messages collection
						const threadHeader = await msgCollection.find(tmid);
						tMessageRecord = threadHeader;
						batch.push(
							threadHeader.prepareUpdate(m => {
								m.tlm = messageDate;
								if (m.tcount) {
									m.tcount += 1;
								}
							})
						);

						try {
							// Find thread message header in Threads collection
							await threadCollection.find(tmid);
						} catch (error) {
							// If there's no record, create one
							batch.push(
								threadCollection.prepareCreate(tm => {
									tm._raw = sanitizedRaw({ id: tmid }, threadCollection.schema);
									if (tm.subscription) {
										tm.subscription.id = rid;
									}
									tm.tmid = tmid;
									tm.msg = threadHeader.msg;
									tm.md = threadHeader.md;
									tm.ts = threadHeader.ts;
									tm._updatedAt = messageDate;
									tm.status = messagesStatus.SENT; // Original message was sent already
									tm.u = threadHeader.u;
									tm.t = threadHeader.t;
									tm.attachments = threadHeader.attachments;
									tm.e2e = threadHeader.e2e;
									tm.content = threadHeader.content;
								})
							);
						}
					} catch (e) {
						log(e);
					}

					batch.push(
						threadMessagesCollection.prepareCreate(tm => {
							tm._raw = sanitizedRaw({ id: messageId }, threadMessagesCollection.schema);
							if (tm.subscription) {
								tm.subscription.id = rid;
							}
							tm.rid = tmid;
							tm.msg = msg;
							tm.ts = messageDate;
							tm._updatedAt = messageDate;
							tm.status = status;
							tm.u = {
								_id: user.id || '1',
								username: user.username,
								name: user.name
							};
							tm.t = type;
							if (type === E2E_MESSAGE_TYPE) {
								tm.e2e = E2E_STATUS.DONE as E2EType;
							}
						})
					);
				}

				// Create the message sent in Messages collection
				batch.push(
					msgCollection.prepareCreate(m => {
						m._raw = sanitizedRaw({ id: messageId }, msgCollection.schema);
						if (m.subscription) {
							m.subscription.id = rid;
						}
						m.msg = msg;
						m.ts = messageDate;
						m._updatedAt = messageDate;
						m.status = status;
						m.resendOnReconnect = resendOnReconnect;
						m.u = {
							_id: user.id || '1',
							username: user.username,
							name: user.name
						};
						if (tmid) {
							m.tmid = tmid;
							m.tmsg = tMessageRecord?.msg;
							m.tshow = tshow;
						}
						m.t = type;
						if (type === E2E_MESSAGE_TYPE) {
							m.e2e = E2E_STATUS.DONE as E2EType;
						}
					})
				);

				try {
					const room = await subsCollection.find(rid);
					if (room.draftMessage) {
						batch.push(
							room.prepareUpdate(r => {
								r.draftMessage = null;
							})
						);
					}
				} catch (e) {
					// Do nothing
				}

				await db.batch(batch);
			});
		} catch (e) {
			log(e);
			return;
		}

		if (message) {
			const delivery = await deliverMessage({ message, session });
			await saveDelivery({ messageId, session, delivery });
		}
	} catch (e) {
		log(e);
	}
}
