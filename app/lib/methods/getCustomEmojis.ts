import { Q } from '@nozbe/watermelondb';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import { store as reduxStore } from '../store/auxStore';
import database from '../database';
import log from './helpers/log';
import { setCustomEmojis as setCustomEmojisAction } from '~/actions/customEmojis';
import { type ICustomEmojiDescriptor } from '~/definitions/ICustomEmojiDescriptor';
import { type ICustomEmojis } from '~/definitions/IEmoji';
import { type Serialized } from '~/definitions/rest/helpers';
import sdk from '../services/sdk';
import { compareServerVersion } from './helpers/compareServerVersion';
import { partitionCatalogUpdates } from './helpers/partitionCatalogUpdates';
import { type TAppDatabase } from '../database/interfaces';

interface IUpdateEmojis {
	update?: Serialized<ICustomEmojiDescriptor>[];
	remove?: { _id: string }[];
}

const getUpdatedSince = async (db: TAppDatabase) => {
	const [latest] = await db.get('custom_emojis').query(Q.sortBy('_updated_at', Q.desc), Q.take(1)).fetch();
	return latest?._updatedAt?.toISOString() ?? null;
};

const updateEmojis = async (db: TAppDatabase, { update, remove }: IUpdateEmojis) => {
	if (!update?.length && !remove?.length) {
		return;
	}

	try {
		await db.write(async () => {
			const emojisCollection = db.get('custom_emojis');
			const allRecords = await emojisCollection.query().fetch();
			const { toCreate, toUpdate } = partitionCatalogUpdates(allRecords, update ?? []);
			const emojisToCreate = toCreate.map(emoji =>
				emojisCollection.prepareCreate(e => {
					e._raw = sanitizedRaw({ id: emoji._id }, emojisCollection.schema);
					Object.assign(e, emoji);
				})
			);
			const emojisToUpdate = toUpdate.map(({ record, changes }) =>
				record.prepareUpdate(emoji => {
					Object.assign(emoji, changes);
				})
			);
			const removedIds = new Set(remove?.map(emoji => emoji._id));
			const emojisToDelete = allRecords.filter(emoji => removedIds.has(emoji.id)).map(emoji => emoji.prepareDestroyPermanently());

			await db.batch([...emojisToCreate, ...emojisToUpdate, ...emojisToDelete]);
		});
		return true;
	} catch (e) {
		log(e);
	}
};

export async function setCustomEmojis() {
	const db = database.active;
	const emojisCollection = db.get('custom_emojis');
	const allEmojis = await emojisCollection.query().fetch();
	if (db !== database.active) {
		return;
	}
	const parsed = allEmojis.reduce((ret: ICustomEmojis, item) => {
		if (item.name) {
			ret[item.name] = {
				name: item.name,
				extension: item.extension
			};
		}

		if (item.aliases) {
			item.aliases.forEach(alias => {
				if (item.name) {
					ret[alias] = {
						name: item.name,
						extension: item.extension
					};
				}
			});
		}

		return ret;
	}, {});
	reduxStore.dispatch(setCustomEmojisAction(parsed));
}

export function getCustomEmojis() {
	return new Promise<void>(async resolve => {
		try {
			const serverVersion = reduxStore.getState().server.version as string;
			const db = database.active;
			const updatedSince = await getUpdatedSince(db);
			if (db !== database.active) {
				return resolve();
			}

			// if server version is lower than 0.75.0, fetches from old api
			if (compareServerVersion(serverVersion, 'lowerThan', '0.75.0')) {
				// RC 0.61.0
				const result = await sdk.get('emoji-custom');
				if (!('emojis' in result)) {
					return resolve();
				}
				const emojis = result.emojis.filter(
					({ _updatedAt }) => !updatedSince || (_updatedAt && new Date(_updatedAt).toISOString() > updatedSince)
				);
				const changedEmojis = await updateEmojis(db, { update: emojis });

				// `setCustomEmojis` is fired on selectServer
				// We run it again only if emojis were changed
				if (changedEmojis && db === database.active) {
					setCustomEmojis();
				}
				return resolve();
			}
			const params: { updatedSince: string } = { updatedSince: '' };
			if (updatedSince) {
				params.updatedSince = updatedSince;
			}

			// RC 0.75.0
			const result = await sdk.get('emoji-custom.list', params);

			if (!result.success) {
				return resolve();
			}

			const { emojis } = result;
			const { update, remove } = emojis;
			const changedEmojis = await updateEmojis(db, { update, remove });

			// `setCustomEmojis` is fired on selectServer
			// We run it again only if emojis were changed
			if (changedEmojis && db === database.active) {
				setCustomEmojis();
			}

			return resolve();
		} catch (e) {
			log(e);
			return resolve();
		}
	});
}
