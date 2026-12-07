import Subscription from '../Subscription';

// RoomStore's field selectors depend on an unchanged @json field returning the same reference
// across observe() emits; that stability comes from WatermelonDB's `{ memo: true }` option.
const makeRecord = (raw: Record<string, unknown>) => {
	const record = Object.create(Subscription.prototype);
	record._raw = raw;
	return record;
};

describe.each([
	['tunread', 'tunread', JSON.stringify(['1', '2'])],
	['tunreadUser', 'tunread_user', JSON.stringify(['1'])],
	['tunreadGroup', 'tunread_group', JSON.stringify(['1'])],
	['visitor', 'visitor', JSON.stringify({ status: 'online' })],
	['source', 'source', JSON.stringify({ type: 'app' })],
	['abacAttributes', 'abac_attributes', JSON.stringify([{ key: 'k', values: ['v'] }])],
	['ignored', 'ignored', JSON.stringify(['uid-1'])],
	['lastMessage', 'last_message', JSON.stringify({ msg: 'hi' })]
])('Subscription %s @json memo', (field, column, rawValue) => {
	it('returns the identical reference on repeated reads', () => {
		const record = makeRecord({ [column]: rawValue });

		expect(record[field]).toBe(record[field]);
	});
});
