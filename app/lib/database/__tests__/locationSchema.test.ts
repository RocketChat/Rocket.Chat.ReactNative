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
	])('P4: %s reads `location` from the JSON column', (_name, Model) => {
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
			['a string', 'somewhere']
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
});
