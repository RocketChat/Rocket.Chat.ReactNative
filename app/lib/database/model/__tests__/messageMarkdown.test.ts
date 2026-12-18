import { Database, type Model } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { type Root } from '@rocket.chat/message-parser';

import normalizeMessage from '~/lib/methods/helpers/normalizeMessage';
import Message from '../Message';
import Thread from '../Thread';
import ThreadMessage from '../ThreadMessage';
import appSchema from '../../schema/app';

type TMarkdownRecord = Model & { md?: Root; asPlain: () => { md?: Root } };

const serverRoot = [{ type: 'PARAGRAPH', value: [{ type: 'BOLD', value: [{ type: 'PLAIN_TEXT', value: 'hi' }] }] }] as Root;

const createDatabase = () => {
	const adapter = new LokiJSAdapter({ schema: appSchema, useWebWorker: false, useIncrementalIndexedDB: false });
	return new Database({ adapter, modelClasses: [Message, Thread, ThreadMessage] });
};

const storeServerMessage = (db: Database, table: string, serverMessage: object) =>
	db.write(() =>
		db.get<TMarkdownRecord>(table).create(record => {
			record._raw = sanitizedRaw({ id: 'message-1' }, db.get(table).schema);
			Object.assign(record, normalizeMessage(serverMessage));
		})
	);

describe.each(['messages', 'threads', 'thread_messages'])('markdown tree stored in %s', table => {
	it('keeps the tree the server sent', async () => {
		const db = createDatabase();

		const record = await storeServerMessage(db, table, { _id: 'message-1', msg: '**hi**', md: serverRoot });

		expect(record.md).toEqual(serverRoot);
		expect(record.asPlain().md).toEqual(serverRoot);
	});

	it('drops the stored tree when an edit arrives without one', async () => {
		const db = createDatabase();
		const record = await storeServerMessage(db, table, { _id: 'message-1', msg: '**hi**', md: serverRoot });

		await db.write(() =>
			record.update(stored => {
				Object.assign(stored, normalizeMessage({ _id: 'message-1', msg: 'edited past the parse limit' }));
			})
		);

		expect(record.md).toBeFalsy();
	});
});
