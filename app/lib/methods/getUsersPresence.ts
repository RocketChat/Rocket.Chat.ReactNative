import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { Q } from '@nozbe/watermelondb';

import { type IActiveUsers } from '~/reducers/activeUsers';
import { store as reduxStore } from '../store/auxStore';
import { clearActiveUsers, setActiveUsers } from '~/actions/activeUsers';
import { setUser } from '~/actions/login';
import database from '../database';
import { type IUser } from '~/definitions/IUser';
import sdk from '../services/sdk';
import { compareServerVersion } from './helpers/compareServerVersion';
import { normalizeStatusExpiresAt } from './helpers/normalizeStatusExpiresAt';
import log from './helpers/log';
import userPreferences from './userPreferences';
import { NOTIFICATION_PRESENCE_CAP } from '../constants/notifications';
import { setNotificationPresenceCap } from '~/actions/app';

export const _activeUsersSubTimeout: { activeUsersSubTimeout: boolean | ReturnType<typeof setTimeout> | number } = {
	activeUsersSubTimeout: false
};

export function subscribeUsersPresence() {
	const serverVersion = reduxStore.getState().server.version as string;

	// if server is lower than 1.1.0
	if (compareServerVersion(serverVersion, 'lowerThan', '1.1.0')) {
		if (_activeUsersSubTimeout.activeUsersSubTimeout) {
			clearTimeout(_activeUsersSubTimeout.activeUsersSubTimeout as number);
			_activeUsersSubTimeout.activeUsersSubTimeout = false;
		}
		_activeUsersSubTimeout.activeUsersSubTimeout = setTimeout(() => {
			sdk.subscribe('activeUsers');
		}, 5000);
	} else if (compareServerVersion(serverVersion, 'lowerThan', '4.1.0')) {
		sdk.subscribe('stream-notify-logged', 'user-status');
	}

	// RC 0.49.1
	sdk.subscribe('stream-notify-logged', 'updateAvatar');
	// RC 0.58.0
	sdk.subscribe('stream-notify-logged', 'Users:NameChanged');
}

let usersBatch: string[] = [];

const indexUsersById = (users: IUser[], requestedUserCount: number) => {
	if (requestedUserCount < 2) {
		return;
	}
	const usersById = new Map<string, IUser>();
	for (const user of users) {
		if (!usersById.has(user._id)) {
			usersById.set(user._id, user);
		}
	}
	return usersById;
};

export async function getUsersPresence(usersParams: string[], onRequestFailure?: (error: unknown) => void) {
	const serverVersion = reduxStore.getState().server.version as string;
	const { user: loggedUser } = reduxStore.getState().login;
	const { Presence_broadcast_disabled: presenceBroadcastDisabled } = reduxStore.getState().settings;

	// Skip presence fetch if broadcasting is disabled on the server
	if (presenceBroadcastDisabled) {
		return;
	}

	// if server is greather than or equal 1.1.0
	if (compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '1.1.0')) {
		let params = {};

		// if server is greather than or equal 3.0.0
		if (compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '3.0.0')) {
			// if not have any id
			if (!usersParams.length) {
				return;
			}
			// Request userPresence on demand
			params = { ids: usersParams.join(',') };
		}

		try {
			// RC 1.1.0
			const result = (await sdk.get('users.presence' as any, params as any).catch((error: unknown) => {
				onRequestFailure?.(error);
				throw error;
			})) as any;

			if (compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '4.1.0')) {
				sdk.subscribeRaw('stream-user-presence', ['', { added: usersParams }]).catch(log);
			}

			if (result.success) {
				const users: IUser[] = result.users;
				const usersById = indexUsersById(users, usersParams.length);

				const activeUsers = usersParams.reduce((ret: IActiveUsers, id) => {
					const user = usersById ? usersById.get(id) : users.find(candidate => candidate._id === id);
					const presence: Pick<IUser, 'status' | 'statusText' | 'statusExpiresAt' | 'statusSource'> = user ?? {
						status: 'offline'
					};
					const { status, statusText, statusExpiresAt, statusSource } = presence;
					const normalizedStatusExpiresAt = normalizeStatusExpiresAt(statusExpiresAt);

					if (loggedUser && loggedUser.id === id) {
						reduxStore.dispatch(setUser({ status, statusText, statusExpiresAt: normalizedStatusExpiresAt, statusSource }));
					}

					ret[id] = { status, statusText, statusExpiresAt: normalizedStatusExpiresAt, statusSource };
					return ret;
				}, {});
				reduxStore.dispatch(setActiveUsers(activeUsers));

				const db = database.active;
				const userCollection = db.get('users');
				await db.write(async () => {
					const userRecords = await userCollection.query(Q.where('id', Q.oneOf(users.map(user => user._id)))).fetch();
					const userRecordsById = new Map(userRecords.map(userRecord => [userRecord.id, userRecord]));
					const preparedUsers = users.map(user => {
						const userRecord = userRecordsById.get(user._id);
						if (userRecord) {
							return userRecord.prepareUpdate(record => {
								Object.assign(record, user);
							});
						}
						return userCollection.prepareCreate(record => {
							record._raw = sanitizedRaw({ id: user._id }, userCollection.schema);
							Object.assign(record, user);
						});
					});
					await db.batch(preparedUsers);
				});
			}
		} catch {
			// do nothing
		}
	}
}

let usersTimer: ReturnType<typeof setTimeout> | null = null;

export function getUserPresence(uid: string) {
	if (!usersTimer) {
		usersTimer = setTimeout(() => {
			getUsersPresence(usersBatch);
			usersBatch = [];
			usersTimer = null;
		}, 2000);
	}

	if (uid) {
		usersBatch.push(uid);
	}
}

export const setPresenceCap = async (enabled: boolean) => {
	if (enabled) {
		const notificationPresenceCap = await userPreferences.getBool(NOTIFICATION_PRESENCE_CAP);
		if (notificationPresenceCap !== false) {
			userPreferences.setBool(NOTIFICATION_PRESENCE_CAP, true);
			reduxStore.dispatch(setNotificationPresenceCap(true));
		}
	} else {
		userPreferences.removeItem(NOTIFICATION_PRESENCE_CAP);
		reduxStore.dispatch(setNotificationPresenceCap(false));
	}
};

export const getDirectMessageUserIds = async (): Promise<string[]> => {
	try {
		const db = database.active;
		const loggedUserId = reduxStore.getState().login.user?.id;
		const subscriptionsCollection = db.get('subscriptions');
		const subscriptions = await subscriptionsCollection
			.query(Q.where('t', 'd'), Q.where('open', true), Q.where('archived', false))
			.fetch();
		const userIds = subscriptions
			.flatMap((sub: { uids?: string[] }) => sub.uids || [])
			.filter((uid): uid is string => Boolean(uid) && uid !== loggedUserId);
		return [...new Set(userIds)];
	} catch (e) {
		log(e);
		return [];
	}
};

export const refreshDmUsersPresence = async (): Promise<void> => {
	try {
		const { server: requestedServer } = reduxStore.getState().server;
		const userIds = await getDirectMessageUserIds();
		if (userIds.length > 0) {
			await getUsersPresence(userIds, error => {
				const isRateLimited = (error as { status?: number } | undefined)?.status === 429;
				const isSameWorkspace = reduxStore.getState().server.server === requestedServer;
				if (isSameWorkspace && !isRateLimited) {
					reduxStore.dispatch(clearActiveUsers());
				}
			});
		}
	} catch (e) {
		log(e);
	}
};
