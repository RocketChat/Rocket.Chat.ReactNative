import { Q } from '@nozbe/watermelondb';

import { getSubscriptionSearchClause, sanitizeLikeString } from '../database/utils';
import database from '../database/index';
import { store as reduxStore } from '../store/auxStore';
import { spotlight } from '../services/restApi';
import { type ISearch, type ISearchLocal } from '~/definitions/ISearch';
import { type IUserMessage } from '~/definitions/IMessage';
import { SubscriptionType, type TSubscriptionModel } from '~/definitions/ISubscription';
import { isGroupChat } from './helpers/isGroupChat';
import { isReadOnly, isReadOnlySync } from './helpers/isReadOnly';
import { isE2EEDisabledEncryptedRoom, isMissingRoomE2EEKey } from '../encryption/utils';

export type TSearch = ISearchLocal | IUserMessage | ISearch;

let debounce: null | ((reason: string) => void) = null;

export const localSearchSubscription = async ({
	text = '',
	filterUsers = true,
	filterRooms = true,
	filterMessagingAllowed = false
}): Promise<ISearchLocal[]> => {
	const searchText = text.trim();
	const db = database.active;
	let subscriptions = await db
		.get('subscriptions')
		.query(getSubscriptionSearchClause(searchText), Q.sortBy('room_updated_at', Q.desc))
		.fetch();

	if (filterUsers && !filterRooms) {
		subscriptions = subscriptions.filter(item => item.t === 'd' && !isGroupChat(item));
	} else if (!filterUsers && filterRooms) {
		subscriptions = subscriptions.filter(item => item.t !== 'd' || isGroupChat(item));
	}

	if (filterMessagingAllowed) {
		const { login, encryption, permissions } = reduxStore.getState();
		const username = login.user.username as string;
		const encryptionEnabled = encryption.enabled as boolean;
		const filteredSubscriptions = await Promise.all(
			subscriptions.map(async item => {
				const readOnly =
					item.id === item.rid && database.active === db
						? isReadOnlySync(item, username, permissions['post-readonly'], login.user.roles ?? [])
						: await isReadOnly(item, username);
				if (readOnly) {
					return null;
				}

				if (isMissingRoomE2EEKey({ encryptionEnabled, roomEncrypted: item.encrypted, E2EKey: item.E2EKey })) {
					return null;
				}
				if (isE2EEDisabledEncryptedRoom({ encryptionEnabled, roomEncrypted: item.encrypted })) {
					return null;
				}

				return item;
			})
		);
		subscriptions = filteredSubscriptions.filter(item => item !== null) as TSubscriptionModel[];
	}

	const search = subscriptions.map(item => ({
		_id: item._id,
		rid: item.rid,
		name: item.name,
		fname: item.fname,
		avatarETag: item.avatarETag,
		t: item.t,
		encrypted: item.encrypted,
		lastMessage: item.lastMessage,
		status: item.status,
		teamMain: item.teamMain,
		prid: item.prid,
		f: item.f
	})) as ISearchLocal[];
	return search;
};

export const localSearchUsersMessageByRid = async ({ text = '', rid = '' }): Promise<IUserMessage[]> => {
	const userId = reduxStore.getState().login.user.id;
	const numberOfSuggestions = reduxStore.getState().settings.Number_of_users_autocomplete_suggestions as number;
	const searchText = text.trim();
	const db = database.active;
	const likeString = sanitizeLikeString(searchText);
	const messages = await db
		.get('messages')
		.query(
			Q.and(Q.where('rid', rid), Q.where('u', Q.notLike(`%${userId}%`)), Q.where('t', null)),
			Q.sortBy('ts', Q.desc),
			Q.take(50)
		)
		.fetch();

	const regExp = new RegExp(`${likeString}`, 'i');
	const users = messages.map(message => message.u);

	const usersFromLocal = users
		.filter((item1, index) => users.findIndex(item2 => item2._id === item1._id) === index) // Remove duplicated data from response
		.filter(user => user?.name?.match(regExp) || user?.username?.match(regExp))
		.slice(0, text ? 2 : numberOfSuggestions);

	return usersFromLocal;
};

interface ISearchParams {
	text?: string;
	filterUsers?: boolean;
	filterRooms?: boolean;
	rid?: string;
}

// the users provided by localSearchUsersMessageByRid return the username properly, data.username
// Example: Diego Mello's user -> {name: "Diego Mello", username: "diego.mello"}
// Meanwhile, the username provided by localSearchSubscription is in name's property
// Example: Diego Mello's subscription -> {fname: "Diego Mello",  name: "diego.mello"}
export const searchLocal = ({
	text = '',
	filterUsers = true,
	filterRooms = true,
	rid = ''
}: ISearchParams): Promise<TSearch[]> => {
	if (rid && filterUsers) {
		return localSearchUsersMessageByRid({ text, rid });
	}
	return localSearchSubscription({ text, filterUsers, filterRooms });
};

const appendSpotlightUsers = (data: TSearch[], users: ISearch[], rid: string) => {
	const remoteUsernames = new Set<string | undefined>(users.map(user => user.username));
	for (const entry of data) {
		remoteUsernames.delete(rid && 'username' in entry ? entry.username : entry.name);
	}
	const userIds = new Set<string>();
	for (const user of users) {
		if (userIds.has(user._id)) {
			continue;
		}
		userIds.add(user._id);
		if (remoteUsernames.has(user.username)) {
			data.push({
				...user,
				rid: user.username,
				name: user.username,
				fname: user.name,
				t: SubscriptionType.DIRECT,
				search: true
			});
		}
	}
};

const appendSpotlightRooms = (data: TSearch[], rooms: ISearch[]) => {
	const remoteRoomIds = new Set(rooms.map(room => room._id));
	for (const entry of data) {
		if ('rid' in entry) {
			remoteRoomIds.delete(entry.rid);
		}
	}
	for (const room of rooms) {
		if (remoteRoomIds.delete(room._id)) {
			data.push({ ...room, rid: room._id, search: true });
		}
	}
};

// Augments the already-computed local results with the spotlight (backend) results.
// Callers are expected to render `localData` first and then re-render with the value
// returned here, so the UI never blocks on the network round-trip.
export const searchRemote = async ({
	text = '',
	filterUsers = true,
	filterRooms = true,
	rid = '',
	localData = []
}: ISearchParams & { localData?: TSearch[] }): Promise<TSearch[]> => {
	const searchText = text.trim();

	if (debounce) {
		debounce('cancel');
	}

	const data: TSearch[] = [...localData];
	const usernames =
		rid && filterUsers
			? (localData as IUserMessage[]).map(sub => sub.username as string)
			: (localData as ISearchLocal[]).map(sub => sub.name);

	try {
		if (searchText) {
			const { users, rooms } = (await Promise.race([
				spotlight(searchText, usernames, { users: filterUsers, rooms: filterRooms, mentions: true }, rid),
				new Promise((_resolve, reject) => (debounce = reject))
			])) as { users: ISearch[]; rooms: ISearch[] };

			if (filterUsers && users.length > 0) {
				appendSpotlightUsers(data, users, rid);
			}
			if (filterRooms && rooms.length > 0) {
				appendSpotlightRooms(data, rooms);
			}
		}
		debounce = null;
		return data;
	} catch (e) {
		console.warn(e);
		return data;
	}
};

export const search = async ({
	text = '',
	filterUsers = true,
	filterRooms = true,
	rid = '',
	onLocal
}: ISearchParams & { onLocal?: (localData: TSearch[]) => void }): Promise<TSearch[]> => {
	const localData = await searchLocal({ text, filterUsers, filterRooms, rid });
	onLocal?.(localData);
	return searchRemote({ text, filterUsers, filterRooms, rid, localData });
};
