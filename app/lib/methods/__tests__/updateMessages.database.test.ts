import { DatabaseSync } from 'node:sqlite';
import { Database, type Model, type Query } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import { type TMessageModel } from '~/definitions/IMessage';
import database from '../../database';
import Message from '../../database/model/Message';
import Thread from '../../database/model/Thread';
import ThreadMessage from '../../database/model/ThreadMessage';
import appSchema from '../../database/schema/app';
import { MessageTypeLoad } from '../../constants/messageTypeLoad';
import { generateLoadMoreId } from '../helpers/generateLoadMoreId';
import updateMessages from '../updateMessages';

jest.mock('../../database', () => ({ active: null }));
jest.mock('../../encryption', () => ({
	Encryption: { decryptMessages: (messages: unknown[]) => Promise.resolve(messages) }
}));

const TABLES = ['messages', 'threads', 'thread_messages'] as const;
type TTable = (typeof TABLES)[number];

const { default: encodeQuery } = jest.requireActual<{ default: (query: ReturnType<Query<Model>['serialize']>) => [string] }>(
	'@nozbe/watermelondb/adapters/sqlite/encodeQuery'
);
const { encodeSchema } = jest.requireActual<{ encodeSchema: (schema: typeof appSchema) => string }>(
	'@nozbe/watermelondb/adapters/sqlite/encodeSchema'
);

const rid = 'this-room';
const otherRid = 'other-room';

let db: Database;

beforeEach(() => {
	const adapter = new LokiJSAdapter({ schema: appSchema, useWebWorker: false, useIncrementalIndexedDB: false });
	db = new Database({ adapter, modelClasses: [Message, Thread, ThreadMessage] });
	Object.assign(database, { active: db });
});

const store = (table: TTable, id: string, room: string, fields: Record<string, unknown> = {}) =>
	db.write(() =>
		db.get<Model>(table).create(record => {
			const roomColumn = table === 'thread_messages' ? 'subscription_id' : 'rid';
			record._raw = sanitizedRaw({ id, [roomColumn]: room, ...fields }, db.get(table).schema);
		})
	);

const storedIds = async (table: TTable) => {
	const records = await db.get(table).query().fetch();
	return records.map(record => record.id).sort();
};

const incoming = (_id: string, fields: Record<string, unknown> = {}) =>
	({ _id, rid, msg: 'hi', ts: new Date(1), _updatedAt: new Date(2), u: { _id: 'u1' }, ...fields }) as any;

const planFor = (query: Query<Model>) => {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec(encodeSchema(appSchema));
	const [sql] = encodeQuery(query.serialize());
	return sqlite
		.prepare(`explain query plan ${sql}`)
		.all()
		.map(row => row.detail)
		.join(' / ');
};

describe('updateMessages lookups', () => {
	it('searches every table by primary key for a page of Messages', async () => {
		const queries = TABLES.map(table => jest.spyOn(db.get(table), 'query'));
		const page = Array.from({ length: 50 }, (_, index) => incoming(`m${index}`, { tlm: new Date(1), tmid: 'parent' }));

		await updateMessages({ rid, update: page });

		const plans = queries.map(query => planFor(query.mock.results[0].value));
		expect(plans).toEqual(TABLES.map(table => `SEARCH ${table} USING INDEX sqlite_autoindex_${table}_1 (id=?)`));
	});
});

describe('updateMessages room scope', () => {
	it('leaves rows of another Room alone when their ids are removed', async () => {
		await Promise.all(TABLES.map(table => store(table, 'kept', otherRid)));
		await Promise.all(TABLES.map(table => store(table, 'removed', rid)));

		await updateMessages({ rid, update: [], remove: [{ _id: 'kept' }, { _id: 'removed' }] });

		await Promise.all(TABLES.map(async table => expect(await storedIds(table)).toEqual(['kept'])));
	});

	it('replaces only the Loader Row of this Room', async () => {
		await store('messages', generateLoadMoreId('m1'), rid, { t: MessageTypeLoad.MORE });
		await store('messages', generateLoadMoreId('m2'), otherRid, { t: MessageTypeLoad.MORE });

		await updateMessages({ rid, update: [incoming('m1'), incoming('m2')] });

		expect(await storedIds('messages')).toEqual([generateLoadMoreId('m2'), 'm1', 'm2']);
	});

	it('writes nothing when the loaderItem id is only stored under another Room', async () => {
		const loaderItem = (await store('messages', 'loader', otherRid, { t: MessageTypeLoad.MORE })) as TMessageModel;

		await expect(updateMessages({ rid, update: [incoming('m1')], loaderItem })).resolves.toBe(0);

		expect(await storedIds('messages')).toEqual(['loader']);
	});

	it('writes the page and destroys its stored loaderItem', async () => {
		const loaderItem = (await store('messages', 'loader', rid, { t: MessageTypeLoad.MORE })) as TMessageModel;

		await updateMessages({ rid, update: [incoming('m1')], loaderItem });

		expect(await storedIds('messages')).toEqual(['m1']);
	});

	it('writes nothing when the loaderItem is gone', async () => {
		const loaderItem = (await store('messages', 'loader', rid, { t: MessageTypeLoad.MORE })) as TMessageModel;
		await db.write(() => loaderItem.destroyPermanently());

		await expect(updateMessages({ rid, update: [incoming('m1')], loaderItem })).resolves.toBe(0);

		expect(await storedIds('messages')).toEqual([]);
	});

	it('stores one row for an id that arrives twice', async () => {
		await store('messages', 'stored', rid, { msg: 'old' });

		await updateMessages({
			rid,
			update: [incoming('stored', { msg: 'first' }), incoming('stored', { msg: 'second' })]
		});

		const records = await db.get<TMessageModel>('messages').query().fetch();
		expect(records.map(record => record.msg)).toEqual(['first']);
	});

	it('updates and replaces rows of a Room with no Subscription, as in Preview Mode', async () => {
		await store('messages', 'm1', rid, { msg: 'old' });
		await store('messages', generateLoadMoreId('m2'), rid, { t: MessageTypeLoad.MORE });

		await updateMessages({ rid, update: [incoming('m1', { msg: 'new' }), incoming('m2')] });

		expect(await storedIds('messages')).toEqual(['m1', 'm2']);
		expect((await db.get<TMessageModel>('messages').find('m1')).msg).toBe('new');
	});
});
