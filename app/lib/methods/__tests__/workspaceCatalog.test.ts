import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import database from '~/lib/database';
import CustomEmoji from '~/lib/database/model/CustomEmoji';
import Permission from '~/lib/database/model/Permission';
import appSchema from '~/lib/database/schema/app';
import sdk from '~/lib/services/sdk';
import { getCustomEmojis } from '../getCustomEmojis';
import { getPermissions } from '../getPermissions';

jest.mock('~/lib/services/sdk', () => ({ __esModule: true, default: { get: jest.fn(), subscribe: jest.fn() } }));
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ server: { version: mockWorkspaceVersion } }), dispatch: jest.fn() }
}));
jest.mock('../helpers/log', () => ({ __esModule: true, default: jest.fn() }));

const get = sdk.get as jest.Mock;
const emoji = { _id: 'party', name: 'party', extension: 'gif', _updatedAt: new Date('2026-01-01') };
const emojiResponse = (update: (typeof emoji)[] = [], remove: { _id: string }[] = []) => ({
	success: true,
	emojis: { update, remove }
});

let db: typeof database.active;
let mockWorkspaceVersion: string;

beforeEach(() => {
	get.mockReset();
	mockWorkspaceVersion = '8.9.0';
	const adapter = new LokiJSAdapter({
		schema: appSchema,
		useWebWorker: false,
		useIncrementalIndexedDB: false,
		extraLokiOptions: { autosave: false }
	});
	db = new Database({ adapter, modelClasses: [CustomEmoji, Permission] }) as typeof database.active;
	jest.replaceProperty(database, 'active', db);
});

afterEach(() => {
	jest.restoreAllMocks();
});

describe('getPermissions', () => {
	const seed = (...timestamps: (string | null)[]) =>
		db.write(async () => {
			const permissions = db.get('permissions');
			await db.batch(
				timestamps.map((timestamp, index) =>
					permissions.prepareCreate(record => {
						record._raw = sanitizedRaw(
							{ id: `permission-${index}`, _updated_at: timestamp ? Date.parse(timestamp) : null },
							permissions.schema
						);
					})
				)
			);
		});

	it('requests a full refresh when the cached Permissions have no timestamps', async () => {
		await seed(null, null);
		get.mockResolvedValue({ success: true, update: [], remove: [] });

		await getPermissions();

		expect(get).toHaveBeenCalledWith('permissions.listAll', {});
	});

	it('uses the latest timestamp and preserves the first update for a stored Permission', async () => {
		await seed('2026-02-01', '2026-01-01', null, '2026-03-01');
		get.mockResolvedValue({
			success: true,
			update: [
				{ _id: 'permission-0', roles: ['owner'] },
				{ _id: 'permission-0', roles: ['user'] },
				{ _id: 'permission-new', roles: ['leader'] }
			],
			remove: [{ _id: 'permission-1' }]
		});

		await getPermissions();

		expect(get).toHaveBeenCalledWith('permissions.listAll', { updatedSince: '2026-03-01T00:00:00.000Z' });
		const records = await db.get('permissions').query().fetch();
		expect(records.map(({ id }) => id).sort()).toEqual(['permission-0', 'permission-2', 'permission-3', 'permission-new']);
		expect(records.find(record => record.id === 'permission-0')?.roles).toEqual(['owner']);
		expect(records.find(record => record.id === 'permission-new')?.roles).toEqual(['leader']);
	});
});

describe('getCustomEmojis', () => {
	it('fetches only the newest row when the server returns no updates', async () => {
		get.mockResolvedValueOnce(emojiResponse([emoji, { ...emoji, _id: 'wave', _updatedAt: new Date('2026-02-01') }]));
		await getCustomEmojis();
		get.mockResolvedValueOnce(emojiResponse());
		const query = jest.spyOn(db.adapter.underlyingAdapter, 'query');

		await getCustomEmojis();

		expect(get).toHaveBeenNthCalledWith(1, 'emoji-custom.list', { updatedSince: '' });
		expect(get).toHaveBeenNthCalledWith(2, 'emoji-custom.list', { updatedSince: '2026-02-01T00:00:00.000Z' });
		expect(query).toHaveBeenCalledTimes(1);
		expect(query.mock.calls[0][0].description.take).toBe(1);
	});

	it('applies the second response to a row created by an overlapping refresh', async () => {
		let receiveFirst!: (response: ReturnType<typeof emojiResponse>) => void;
		let receiveSecond!: (response: ReturnType<typeof emojiResponse>) => void;
		let signalBothRequested!: () => void;
		const bothRequested = new Promise<void>(resolve => {
			signalBothRequested = resolve;
		});
		get.mockImplementationOnce(
			() =>
				new Promise(resolve => {
					receiveFirst = resolve;
				})
		);
		get.mockImplementationOnce(
			() =>
				new Promise(resolve => {
					receiveSecond = resolve;
					signalBothRequested();
				})
		);

		const first = getCustomEmojis();
		const second = getCustomEmojis();
		await bothRequested;
		receiveFirst(emojiResponse([emoji]));
		await first;
		receiveSecond(emojiResponse([{ ...emoji, extension: 'png' }]));
		await second;

		const records = await db.get('custom_emojis').query().fetch();
		expect(records.map(({ id, extension }) => [id, extension])).toEqual([['party', 'png']]);
	});

	it('applies legacy Custom Emoji responses newer than the cached cursor', async () => {
		mockWorkspaceVersion = '0.74.0';
		get.mockResolvedValueOnce({ emojis: [emoji] });
		await getCustomEmojis();
		get.mockResolvedValueOnce({
			emojis: [
				{ ...emoji, extension: 'jpg' },
				{ ...emoji, _id: 'wave', name: 'wave', _updatedAt: new Date('2026-02-01') }
			]
		});

		await getCustomEmojis();

		expect(get.mock.calls).toEqual([['emoji-custom'], ['emoji-custom']]);
		const records = await db.get('custom_emojis').query().fetch();
		expect(records.map(({ id, extension }) => [id, extension]).sort()).toEqual([
			['party', 'gif'],
			['wave', 'gif']
		]);
	});
});
