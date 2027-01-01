import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import database from '../database';
import { getMessageById } from '../database/services/Message';
import { getThreadById } from '../database/services/Thread';
import log from './helpers/log';
import { Encryption } from '../encryption';
import getSingleMessage from './getSingleMessage';
import { type IMessage } from '~/definitions/IMessage';
import { type IThread, type TThreadModel } from '~/definitions/IThread';
import { type TAppDatabase } from '../database/interfaces';

const buildThreadName = (thread: IThread | IMessage): string | undefined => thread.msg || thread?.attachments?.[0]?.title;

const requestThread = async (tmid: string) => {
	const thread = await getSingleMessage(tmid);
	const decryptedThread = await Encryption.decryptMessage(thread);
	return { thread, decryptedThread };
};

const pendingRequests = new WeakMap<TAppDatabase, Map<string, ReturnType<typeof requestThread>>>();

const requestThreadOnce = (db: TAppDatabase, tmid: string) => {
	const pending = pendingRequests.get(db) ?? new Map<string, ReturnType<typeof requestThread>>();
	pendingRequests.set(db, pending);
	let request = pending.get(tmid);
	if (!request) {
		request = requestThread(tmid).finally(() => pending.delete(tmid));
		pending.set(tmid, request);
	}
	return request;
};

const getThreadName = async (rid: string, tmid: string, messageId: string): Promise<string | undefined> => {
	let tmsg: string | undefined;
	try {
		const db = database.active;
		const threadCollection = db.get('threads');
		let messageRecord = await getMessageById(messageId);
		const threadRecord = await getThreadById(tmid);
		if (threadRecord) {
			tmsg = buildThreadName(threadRecord);
			if (tmsg !== messageRecord?.tmsg) {
				await db.write(async () => {
					await messageRecord?.update(m => {
						m.tmsg = tmsg;
					});
				});
			}
		} else {
			const { thread, decryptedThread } = await requestThreadOnce(db, tmid);
			tmsg = buildThreadName(decryptedThread as IMessage);
			await db.write(async () => {
				const createdMeanwhile = await getThreadById(tmid);
				messageRecord = await getMessageById(messageId);
				if (createdMeanwhile) {
					if (tmsg !== messageRecord?.tmsg) {
						await messageRecord?.update(m => {
							m.tmsg = tmsg;
						});
					}
					return;
				}
				await db.batch(
					threadCollection?.prepareCreate((t: TThreadModel) => {
						t._raw = sanitizedRaw({ id: thread._id }, threadCollection.schema);
						if (t.subscription) t.subscription.id = rid;
						Object.assign(t, { ...thread, ...decryptedThread });
					}),
					messageRecord?.prepareUpdate(m => {
						m.tmsg = tmsg;
					})
				);
			});
		}
	} catch (e) {
		log(e);
	}
	return tmsg;
};

export default getThreadName;
