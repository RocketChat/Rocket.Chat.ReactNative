import { DatabaseSync } from 'node:sqlite';
import { appSchema, tableSchema, type AppSchema } from '@nozbe/watermelondb';
import { type MigrationStep } from '@nozbe/watermelondb/Schema/migrations';

import currentSchema from '../../schema/app';
import migrations from '../migrations';

const { encodeSchema, encodeMigrationSteps } = jest.requireActual<{
	encodeSchema: (schema: AppSchema) => string;
	encodeMigrationSteps: (steps: MigrationStep[]) => string;
}>('@nozbe/watermelondb/adapters/sqlite/encodeSchema');

const withoutThreadMessagesMarkdown = () =>
	appSchema({
		version: 32,
		tables: Object.values(currentSchema.tables).map(table =>
			tableSchema({
				name: table.name,
				columns: table.columnArray.filter(column => !(table.name === 'thread_messages' && column.name === 'md'))
			})
		)
	});

const migrationTo = (version: number) => {
	const migration = migrations.sortedMigrations.find(({ toVersion }) => toVersion === version);
	if (!migration) {
		throw new Error(`no migration to ${version}`);
	}
	return migration.steps;
};

describe('thread_messages markdown migration', () => {
	it('upgrades a schema 32 database and keeps the stored replies', () => {
		const database = new DatabaseSync(':memory:');
		database.exec(encodeSchema(withoutThreadMessagesMarkdown()));
		database
			.prepare(
				"INSERT INTO thread_messages (id, _status, _changed, msg, rid, subscription_id, _updated_at, ts, u) VALUES (?, '', '', ?, ?, ?, 0, 0, '{}')"
			)
			.run('reply-1', '**hi**', 'tmid-1', 'rid-1');

		database.exec(encodeMigrationSteps(migrationTo(33)));
		database.prepare('UPDATE thread_messages SET md = ? WHERE id = ?').run('[{"type":"PARAGRAPH"}]', 'reply-1');

		expect(currentSchema.version).toBe(33);
		expect(database.prepare('SELECT msg, md FROM thread_messages WHERE id = ?').get('reply-1')).toEqual({
			msg: '**hi**',
			md: '[{"type":"PARAGRAPH"}]'
		});
	});
});
