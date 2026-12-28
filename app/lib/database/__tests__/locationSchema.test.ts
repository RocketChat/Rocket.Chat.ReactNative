import appSchema from '../schema/app';
import migrations from '../model/migrations';
import Message from '../model/Message';
import Thread from '../model/Thread';
import ThreadMessage from '../model/ThreadMessage';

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
	])('%s reads `location` from the JSON column', (_name, Model) => {
		expect(make(Model, { location: JSON.stringify(location) }).location).toEqual(location);
	});

	describe.each([
		['Message', Message],
		['Thread', Thread],
		['ThreadMessage', ThreadMessage]
	])('%s', (_name, Model) => {
		it.each([
			['a null coordinate', { type: 'Point', coordinates: [null, 1] }],
			['an out-of-range latitude', { type: 'Point', coordinates: [0, 91] }],
			['an out-of-range longitude', { type: 'Point', coordinates: [181, 0] }],
			['missing coordinates', { type: 'Point' }],
			['a single coordinate', { type: 'Point', coordinates: [10] }],
			['string coordinates', { type: 'Point', coordinates: ['10', '20'] }],
			['a string', 'somewhere'],
			['another GeoJSON type', { type: 'LineString', coordinates: [10, 20] }],
			['no type', { coordinates: [10, 20] }],
			['a non-string type', { type: 1, coordinates: [10, 20] }]
		])('reads a stored location with %s as no location', (_case, stored) => {
			expect(make(Model, { location: JSON.stringify(stored) }).location).toBeUndefined();
		});

		it('keeps a valid location of [0, 0]', () => {
			const origin = { type: 'Point', coordinates: [0, 0] };

			expect(make(Model, { location: JSON.stringify(origin) }).location).toEqual(origin);
		});
	});

	it.each([
		['Message', Message],
		['Thread', Thread],
		['ThreadMessage', ThreadMessage]
	])('%s.asPlain includes location', (_name, Model) => {
		const plain = make(Model, { location: JSON.stringify(location) }).asPlain();

		expect(plain.location).toEqual(location);
	});

	it.each([
		['Message', Message],
		['Thread', Thread],
		['ThreadMessage', ThreadMessage]
	])('%s.asPlain has no location value when the column is empty', (_name, Model) => {
		const plain = make(Model, {}).asPlain();

		expect(plain).toHaveProperty('location');
		expect(plain.location == null).toBe(true);
	});
});

describe('location column', () => {
	const tables = ['messages', 'threads', 'thread_messages'];
	const locationColumn = expect.objectContaining({ name: 'location', type: 'string', isOptional: true });

	it.each(tables)('%s has an optional string `location` column', table => {
		expect((appSchema.tables as any)[table].columns.location).toEqual(locationColumn);
	});

	it('one migration adds `location` to exactly messages, threads and thread_messages', () => {
		const steps = (migrations as any).sortedMigrations.flatMap((migration: any) =>
			migration.steps
				.filter((step: any) => step.type === 'add_columns' && step.columns.some((column: any) => column.name === 'location'))
				.map((step: any) => ({ toVersion: migration.toVersion, step }))
		);

		expect(steps.map(({ step }: any) => step.table).sort()).toEqual([...tables].sort());
		expect(new Set(steps.map(({ toVersion }: any) => toVersion)).size).toBe(1);
		steps.forEach(({ step }: any) => expect(step.columns).toEqual([locationColumn]));
	});
});
