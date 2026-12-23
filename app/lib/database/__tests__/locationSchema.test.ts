import appSchema from '../schema/app';
import migrations from '../model/migrations';
import Message from '../model/Message';
import Thread from '../model/Thread';
import ThreadMessage from '../model/ThreadMessage';

const TABLES = ['messages', 'threads', 'thread_messages'];

describe('schema v35 (location)', () => {
	it('P4: bumps the schema version to 35', () => {
		expect(appSchema.version).toBe(35);
	});

	it.each(TABLES)('P4: %s has an optional string `location` column', table => {
		const column = (appSchema.tables as any)[table].columns.location;

		expect(column).toEqual(
			expect.objectContaining({
				name: 'location',
				type: 'string',
				isOptional: true
			})
		);
	});

	it('P4: the latest migration is toVersion 35 and matches the schema version', () => {
		const sorted = (migrations as any).sortedMigrations;

		expect(sorted[sorted.length - 1].toVersion).toBe(35);
		expect((migrations as any).maxVersion).toBe(appSchema.version);
	});

	it('P4: the v35 migration adds the location column to exactly messages, threads and thread_messages', () => {
		const v35 = (migrations as any).sortedMigrations.find((m: any) => m.toVersion === 35);

		expect(v35).toBeDefined();
		const addColumns = v35.steps.filter((step: any) => step.type === 'add_columns');
		expect(addColumns.map((step: any) => step.table).sort()).toEqual([...TABLES].sort());
		addColumns.forEach((step: any) => {
			expect(step.columns).toEqual([
				expect.objectContaining({
					name: 'location',
					type: 'string',
					isOptional: true
				})
			]);
		});
	});

	it('P4: the v35 migration only adds columns (no other steps)', () => {
		const v35 = (migrations as any).sortedMigrations.find((m: any) => m.toVersion === 35);

		expect(v35.steps.every((step: any) => step.type === 'add_columns')).toBe(true);
	});

	it('P4: existing migrations are untouched: versions 2 to 35 are all present, once', () => {
		const versions = (migrations as any).sortedMigrations.map((m: any) => m.toVersion);

		expect(versions).toEqual(Array.from({ length: 34 }, (_, i) => i + 2));
	});
});

describe('model location field', () => {
	const location = { type: 'Point', coordinates: [10.5, 20.25] };

	const make = (Model: any, raw: Record<string, unknown>) => {
		const record = Object.create(Model.prototype);
		record._raw = raw;
		Object.defineProperty(record, 'subscription', { value: { id: 'rid' } });
		return record;
	};

	it.each([
		['Message', Message],
		['Thread', Thread],
		['ThreadMessage', ThreadMessage]
	])('P4: %s reads `location` from the JSON column', (_name, Model) => {
		expect(make(Model, { location: JSON.stringify(location) }).location).toEqual(location);
	});

	it.each([
		['Message', Message],
		['Thread', Thread],
		['ThreadMessage', ThreadMessage]
	])('P4: %s.asPlain includes location', (_name, Model) => {
		const plain = make(Model, { location: JSON.stringify(location) }).asPlain();

		expect(plain.location).toEqual(location);
	});

	it.each([
		['Message', Message],
		['Thread', Thread],
		['ThreadMessage', ThreadMessage]
	])('P4: %s.asPlain has no location value when the column is empty', (_name, Model) => {
		const plain = make(Model, {}).asPlain();

		expect(plain).toHaveProperty('location');
		expect(plain.location == null).toBe(true);
	});

	it.each([
		['Message', Message],
		['Thread', Thread],
		['ThreadMessage', ThreadMessage]
	])('P4: %s returns the identical location reference on repeated reads (memo)', (_name, Model) => {
		const record = make(Model, { location: JSON.stringify(location) });

		expect(record.location).toEqual(location);
		expect(record.location).toBe(record.location);
	});
});
