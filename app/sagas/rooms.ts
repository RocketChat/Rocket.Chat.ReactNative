import { cancel, put } from 'redux-saga/effects';
import { Q } from '@nozbe/watermelondb';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import { call, delay, fork, race, take } from 'typed-redux-saga';

import { type IMessage } from '../definitions/IMessage';
import { type IThreadResult } from '../definitions/IThread';
import { type TServerModel } from '../definitions/IServer';
import { appSelector } from '../lib/hooks/useAppSelector';
import * as types from '../actions/actionsTypes';
import { type IRoomsRequest, roomsFailure, roomsRefresh, roomsSuccess } from '../actions/rooms';
import database from '../lib/database';
import log from '../lib/methods/helpers/log';
import mergeSubscriptionsRooms from '../lib/methods/helpers/mergeSubscriptionsRooms';
import buildMessage from '../lib/methods/helpers/buildMessage';
import { FULL_ROOMS_SYNC_KEY } from '../lib/database/utils';
import { getRooms } from '../lib/methods/getRooms';
import { subscribeRooms } from '../lib/methods/subscribeRooms';
import sdk from '../lib/services/sdk';

const indexByServerId = <T extends { _id: string }>(records: T[]) => {
	const byId = new Map<string, T>();
	for (const record of records) {
		if (!byId.has(record._id)) {
			byId.set(record._id, record);
		}
	}
	return byId;
};

const updateRooms = function* updateRooms({ server, newRoomsUpdatedAt }: { server: string; newRoomsUpdatedAt: Date }) {
	const serversDB = database.servers;
	const serversCollection = serversDB.get('servers');
	try {
		const serverRecord: TServerModel = yield* call([serversCollection, serversCollection.find], server);

		return serversDB.write(async () => {
			await serverRecord.update(record => {
				record.roomsUpdatedAt = newRoomsUpdatedAt;
			});
		});
	} catch {
		// Server not found
	}
};

const handleRoomsRequest = function* handleRoomsRequest({ params }: IRoomsRequest) {
	try {
		const serversDB = database.servers;
		subscribeRooms();
		const newRoomsUpdatedAt = new Date();
		let roomsUpdatedAt: Date | null | undefined;
		const server = yield* appSelector(state => state.server.server);
		const db = database.active;
		const isFullSyncRequired = yield* call([db.localStorage, db.localStorage.get], FULL_ROOMS_SYNC_KEY);
		if (params.allData) {
			yield put(roomsRefresh());
		} else if (!isFullSyncRequired) {
			const serversCollection = serversDB.get('servers');
			try {
				const serverRecord = yield* call([serversCollection, serversCollection.find], server);
				({ roomsUpdatedAt } = serverRecord);
			} catch {
				// Server not found
			}
		}

		const [subscriptionsResult, roomsResult] = yield* call(getRooms, roomsUpdatedAt);
		const subscriptions = yield* call(mergeSubscriptionsRooms, subscriptionsResult, roomsResult);
		const subCollection = db.get('subscriptions');
		const messagesCollection = db.get('messages');

		const subsIds = subscriptions.map(sub => sub._id).concat(subscriptionsResult.remove.map(sub => sub._id));
		if (subsIds.length) {
			const subscriptionsQuery = subCollection.query(Q.where('_id', Q.oneOf(subsIds)));
			const existingSubs = yield* call([subscriptionsQuery, subscriptionsQuery.fetch]);
			const subscriptionsById = indexByServerId(subscriptions);
			const existingSubscriptionIds = new Set(existingSubs.map(subscription => subscription._id));
			const subsToUpdate = existingSubs.filter(subscription => subscriptionsById.has(subscription._id));
			const subsToCreate = subscriptions.filter(subscription => !existingSubscriptionIds.has(subscription._id));
			const subsToDelete = existingSubs.filter(subscription => !subscriptionsById.has(subscription._id));

			const subscribedRoom = yield* appSelector(state => state.room.subscribedRoom);
			const lastMessages = subscriptions
				/** Checks for opened rooms and filter them out.
				 * It prevents this process to try persisting the same last message on the room messages fetch.
				 * This race condition is easy to reproduce on push notification tap.
				 */
				.filter(sub => subscribedRoom !== sub.rid)
				.map(sub => sub.lastMessage && buildMessage(sub.lastMessage))
				.filter(
					(message): message is (IMessage | IThreadResult) & { _id: string; rid: string } => !!message?._id && !!message.rid
				);
			const lastMessagesIds = lastMessages.map(lm => lm._id).filter(lm => lm);
			const messagesQuery = messagesCollection.query(Q.where('id', Q.oneOf(lastMessagesIds)));
			const existingMessages = yield* call([messagesQuery, messagesQuery.fetch]);
			const lastMessagesById = indexByServerId(lastMessages);
			const existingMessageIds = new Set(existingMessages.map(message => message.id));
			const messagesToUpdate = existingMessages.filter(message => lastMessagesById.has(message.id));
			const messagesToCreate = lastMessages.filter(message => !existingMessageIds.has(message._id));

			const allRecords = [
				...subsToCreate.map(subscription =>
					subCollection.prepareCreate(s => {
						s._raw = sanitizedRaw({ id: subscription.rid }, subCollection.schema);
						return Object.assign(s, subscription);
					})
				),
				...subsToUpdate.map(subscription => {
					try {
						const newSub = subscriptionsById.get(subscription._id);
						if (!newSub) {
							return null;
						}
						return subscription.prepareUpdate(() => {
							if (newSub.announcement) {
								if (newSub.announcement !== subscription.announcement) {
									subscription.bannerClosed = false;
								}
							}
							Object.assign(subscription, newSub);
						});
					} catch (e) {
						log(e);
						return null;
					}
				}),
				...subsToDelete.map(subscription => {
					try {
						return subscription.prepareDestroyPermanently();
					} catch (e) {
						log(e);
						return null;
					}
				}),
				...messagesToCreate.map(message =>
					messagesCollection.prepareCreate(m => {
						m._raw = sanitizedRaw({ id: message._id }, messagesCollection.schema);
						m.subscription!.id = message.rid;
						return Object.assign(m, message);
					})
				),
				...messagesToUpdate.map(message => {
					const newMessage = lastMessagesById.get(message.id);
					return message.prepareUpdate(() => {
						try {
							return Object.assign(message, newMessage);
						} catch (e) {
							log(e);
							return null;
						}
					});
				})
			];

			yield db.write(async () => {
				await db.batch(allRecords.filter(record => record !== null));
			});
		}

		yield updateRooms({ server, newRoomsUpdatedAt });
		if (isFullSyncRequired) {
			yield db.localStorage.remove(FULL_ROOMS_SYNC_KEY);
		}
		yield put(roomsSuccess());
	} catch (e) {
		yield put(roomsFailure(e));
		log(e);
	}
};

const root = function* root() {
	while (true) {
		const params = yield* take<IRoomsRequest>(types.ROOMS.REQUEST);
		const isAuthenticated = yield* appSelector(state => state.login.isAuthenticated);
		if (isAuthenticated && sdk.currentLogin) {
			const roomsRequestTask = yield* fork(handleRoomsRequest, params);
			yield* race({
				roomsSuccess: take(types.ROOMS.SUCCESS),
				roomsFailure: take(types.ROOMS.FAILURE),
				serverReq: take(types.SERVER.SELECT_REQUEST),
				background: take(types.APP_STATE.BACKGROUND),
				logout: take(types.LOGOUT),
				timeout: delay(30000)
			});
			yield cancel(roomsRequestTask);
		}
	}
};
export default root;
