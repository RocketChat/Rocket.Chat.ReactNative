import { DatabaseSync } from 'node:sqlite';
import { appSchema, tableSchema, type AppSchema } from '@nozbe/watermelondb';
import { type MigrationStep } from '@nozbe/watermelondb/Schema/migrations';

import currentSchema from '../../schema/app';
import migrations from '../migrations';

const { encodeSchema, encodeMigrationSteps } = jest.requireActual<{
	encodeSchema: (schema: AppSchema) => string;
	encodeMigrationSteps: (steps: MigrationStep[]) => string;
}>('@nozbe/watermelondb/adapters/sqlite/encodeSchema');

const schemaBeforeResend = () =>
	appSchema({
		version: 34,
		tables: Object.values(currentSchema.tables).map(table =>
			tableSchema({
				name: table.name,
				columns: table.columnArray.filter(column => column.name !== 'resend_on_reconnect')
			})
		)
	});

describe('resend on reconnect migration', () => {
	it('keeps a message that failed on schema 34 and does not mark it to be resent', () => {
		const database = new DatabaseSync(':memory:');
		database.exec(encodeSchema(schemaBeforeResend()));
		database
			.prepare(
				"INSERT INTO messages (id, _status, _changed, msg, status, rid, _updated_at, ts, u, alias, parse_urls) VALUES (?, '', '', ?, ?, ?, 0, 0, '{}', '', '')"
			)
			.run('failed', 'hello', 2, 'rid-1');

		const migration = migrations.sortedMigrations.find(({ toVersion }) => toVersion === currentSchema.version);
		database.exec(encodeMigrationSteps(migration?.steps ?? []));

		expect(database.prepare('SELECT msg, status, resend_on_reconnect FROM messages').all()).toEqual([
			{ msg: 'hello', status: 2, resend_on_reconnect: null }
		]);
		database.prepare('UPDATE messages SET resend_on_reconnect = 1 WHERE id = ?').run('failed');
		expect(database.prepare('SELECT id FROM messages WHERE resend_on_reconnect IS 1').all()).toEqual([{ id: 'failed' }]);
	});
});
