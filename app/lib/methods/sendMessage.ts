import { Alert } from 'react-native';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { type Model } from '@nozbe/watermelondb';

import database from '../database';
import log from './helpers/log';
import { random } from './helpers/random';
import normalizeMessage from './helpers/normalizeMessage';
import { closeUnclosedCodeBlock } from './helpers/closeUnclosedCodeBlock';
import { Encryption } from '../encryption';
import type { E2EType, IMessage, IMessageLocation, MessageType, TMessageModel } from '~/definitions/IMessage';
import type { IUser } from '~/definitions/IUser';
import type { TThreadMessageModel } from '~/definitions/IThreadMessage';
import sdk from '../services/sdk';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '../constants/keys';
import { messagesStatus } from '../constants/messagesStatus';
import { canShareLocationInRoom } from './canShareLocationInRoom';
import I18n from '~/i18n';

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

const changeMessageStatus = async (id: string, status: number, tmid?: string, serverMessage?: IMessage) => {
	const message = normalizeMessage(serverMessage) as IMessage | null;
	const db = database.active;
	const msgCollection = db.get('messages');
	const threadMessagesCollection = db.get('thread_messages');

	try {
		await db.write(async () => {
			const successBatch: Model[] = [];
			const messageRecord = await msgCollection.find(id);
			successBatch.push(messageRecord.prepareUpdate(m => applySendResult(m, status, message)));

			if (tmid) {
				const threadMessageRecord = await threadMessagesCollection.find(id);
				successBatch.push(threadMessageRecord.prepareUpdate(tm => applySendResult(tm, status, message)));
			}

			await db.batch(successBatch);
		});
	} catch (error) {
		// Do nothing
	}
};

async function sendMessageCall(message: any) {
	const { _id, tmid } = message;
	try {
		// RC 0.60.0
		// @ts-ignore
		const result = await sdk.post('chat.sendMessage', { message });
		if (result.success) {
			// @ts-ignore
			return changeMessageStatus(_id, messagesStatus.SENT, tmid, result.message);
		}
	} catch {
		// do nothing
	}
	return changeMessageStatus(_id, messagesStatus.ERROR, tmid);
}

const wouldLeakPlaintextLocation = (message: IMessage) => !!message.location && message.t === E2E_MESSAGE_TYPE;

const encryptOutgoingMessage = async (message: IMessage): Promise<IMessage | undefined> => {
	const encrypted = await Encryption.encryptMessage(message);
	if (encrypted && wouldLeakPlaintextLocation(encrypted)) {
		return undefined;
	}
	return encrypted;
};

export async function resendMessage(message: TMessageModel, tmid?: string) {
	const db = database.active;
	const rid = message.subscription ? message.subscription.id : '';
	try {
		if (message.location && !(await canShareLocationInRoom(rid))) {
			Alert.alert(I18n.t('Location_not_allowed_in_room'));
			return;
		}
		await db.write(async () => {
			await message.update(m => {
				m.status = messagesStatus.TEMP;
			});
		});
		const m = await encryptOutgoingMessage({
			_id: message.id,
			rid,
			msg: message.msg,
			...(tmid && { tmid }),
			...(message.location && { location: message.location })
		} as IMessage);
		if (!m) {
			await changeMessageStatus(message.id, messagesStatus.ERROR, tmid);
			if (message.location) {
				Alert.alert(I18n.t('Location_not_allowed_in_room'));
			}
			return;
		}

		await sendMessageCall(m);
	} catch (e) {
		log(e);
	}
}

export async function sendMessage(
	rid: string,
	text: string,
	tmid: string | undefined,
	user: Partial<Pick<IUser, 'id' | 'username' | 'name'>>,
	options: { tshow?: boolean; location?: IMessageLocation } = {}
): Promise<void> {
	try {
		const { tshow, location } = options;
		const msg = closeUnclosedCodeBlock(text);
		const db = database.active;
		const subsCollection = db.get('subscriptions');
		const msgCollection = db.get('messages');
		const threadCollection = db.get('threads');
		const threadMessagesCollection = db.get('thread_messages');
		const messageId = random(17);

		const message = await encryptOutgoingMessage({
			_id: messageId,
			rid,
			msg,
			tmid,
			tshow,
			...(location && { location })
		} as IMessage);

		const messageDate = new Date();
		const status = message ? messagesStatus.TEMP : messagesStatus.ERROR;

		try {
			await db.write(async () => {
				const batch: Model[] = [];
				let tMessageRecord: TMessageModel;

				// If it's replying to a thread
				if (tmid) {
					try {
						// Find thread message header in Messages collection
						tMessageRecord = await msgCollection.find(tmid);
						batch.push(
							tMessageRecord.prepareUpdate(m => {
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
									tm.msg = tMessageRecord.msg;
									tm.md = tMessageRecord.md;
									tm.ts = tMessageRecord.ts;
									tm._updatedAt = messageDate;
									tm.status = messagesStatus.SENT; // Original message was sent already
									tm.u = tMessageRecord.u;
									tm.t = tMessageRecord.t;
									tm.attachments = tMessageRecord.attachments;
									tm.e2e = tMessageRecord.e2e;
									tm.content = tMessageRecord.content;
								})
							);
						}

						// Create the message sent in ThreadMessages collection
						batch.push(
							threadMessagesCollection.prepareCreate(tm => {
								tm._raw = sanitizedRaw({ id: messageId }, threadMessagesCollection.schema);
								if (tm.subscription) {
									tm.subscription.id = rid;
								}
								tm.rid = tmid;
								tm.msg = msg;
								if (location) {
									tm.location = location;
								}
								tm.ts = messageDate;
								tm._updatedAt = messageDate;
								tm.status = status;
								tm.u = {
									_id: user.id || '1',
									username: user.username,
									name: user.name
								};
								tm.t = message?.t as MessageType;
								if (message?.t === E2E_MESSAGE_TYPE) {
									tm.e2e = E2E_STATUS.DONE as E2EType;
								}
							})
						);
					} catch (e) {
						log(e);
					}
				}

				// Create the message sent in Messages collection
				batch.push(
					msgCollection.prepareCreate(m => {
						m._raw = sanitizedRaw({ id: messageId }, msgCollection.schema);
						if (m.subscription) {
							m.subscription.id = rid;
						}
						m.msg = msg;
						if (location) {
							m.location = location;
						}
						m.ts = messageDate;
						m._updatedAt = messageDate;
						m.status = status;
						m.u = {
							_id: user.id || '1',
							username: user.username,
							name: user.name
						};
						if (tmid && tMessageRecord) {
							m.tmid = tmid;
							// m.tlm = messageDate; // I don't think this is necessary... leaving it commented just in case...
							m.tmsg = tMessageRecord.msg;
							m.tshow = tshow;
						}
						m.t = message?.t as MessageType;
						if (message?.t === E2E_MESSAGE_TYPE) {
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
			await sendMessageCall(message);
		}
	} catch (e) {
		log(e);
	}
}
