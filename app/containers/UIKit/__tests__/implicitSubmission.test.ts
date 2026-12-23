import { countImplicitSubmissionFields } from '../utils';

const label = { type: 'plain_text', text: 'Label' };
const input = (element: object) => ({
	type: 'input',
	blockId: 'b',
	label,
	element
});
const actions = (elements: object[]) => ({
	type: 'actions',
	blockId: 'b',
	elements
});
const section = (accessory: object) => ({
	type: 'section',
	blockId: 'b',
	text: label,
	accessory
});
const option = { text: label, value: 'v' };

// Every shape carries its own hard-coded oracle count.
const shapes: [string, object, number][] = [
	['input/single-line plain', input({ type: 'plain_text_input', actionId: 'a' }), 1],
	['input/multiline plain', input({ type: 'plain_text_input', actionId: 'a', multiline: true }), 0],
	['input/datepicker', input({ type: 'datepicker', actionId: 'a' }), 1],
	['input/time_picker', input({ type: 'time_picker', actionId: 'a' }), 1],
	['input/static_select', input({ type: 'static_select', actionId: 'a', options: [option] }), 1],
	['input/multi_static_select', input({ type: 'multi_static_select', actionId: 'a', options: [option] }), 1],
	['input/radio_button', input({ type: 'radio_button', actionId: 'a', options: [option] }), 0],
	['actions/[datepicker]', actions([{ type: 'datepicker', actionId: 'a' }]), 1],
	['actions/[button]', actions([{ type: 'button', actionId: 'a', text: label }]), 0],
	[
		'actions/[datepicker, time_picker]',
		actions([
			{ type: 'datepicker', actionId: 'a' },
			{ type: 'time_picker', actionId: 'b' }
		]),
		2
	],
	['section/datepicker accessory', section({ type: 'datepicker', actionId: 'a' }), 1],
	['section/image accessory', section({ type: 'image', imageUrl: 'http://x/y.png', altText: 'y' }), 0],
	[
		'context/plain_text_input-shaped elements',
		{
			type: 'context',
			blockId: 'b',
			elements: [{ type: 'plain_text_input', actionId: 'a' }]
		},
		0
	],
	[
		'conditional/single-line plain',
		{
			type: 'conditional',
			blockId: 'b',
			render: [input({ type: 'plain_text_input', actionId: 'a' })]
		},
		1
	]
];

const combinations = (length: number): number[][] => {
	if (length === 0) {
		return [[]];
	}
	return combinations(length - 1).flatMap(rest => shapes.map((_, index) => [index, ...rest]));
};

describe('countImplicitSubmissionFields', () => {
	describe.each([0, 1, 2, 3])('every list of %i blocks', length => {
		it('matches the oracle sum of per-shape counts', () => {
			const lists = combinations(length);
			expect(lists).toHaveLength(shapes.length ** length);
			const mismatches = lists
				.map(indexes => ({
					names: indexes.map(i => shapes[i][0]),
					expected: indexes.reduce((sum, i) => sum + shapes[i][2], 0),
					actual: countImplicitSubmissionFields(indexes.map(i => shapes[i][1]))
				}))
				.filter(({ expected, actual }) => expected !== actual);
			expect(mismatches).toEqual([]);
		});
	});

	it.each(shapes)('counts %s', (_, block, expected) => {
		expect(countImplicitSubmissionFields([block])).toBe(expected);
	});

	it('returns 0 for undefined blocks', () => {
		expect(countImplicitSubmissionFields(undefined)).toBe(0);
	});

	it.each([
		['a number', 5],
		['an object', {}],
		['a string', 'abc']
	])('returns 0 for %s instead of a list', (_, blocks) => {
		expect(countImplicitSubmissionFields(blocks)).toBe(0);
	});

	it('counts nothing for a conditional block whose render is not a list', () => {
		expect(
			countImplicitSubmissionFields([{ type: 'conditional', render: input({ type: 'plain_text_input', actionId: 'a' }) }])
		).toBe(0);
		expect(
			countImplicitSubmissionFields([{ type: 'conditional', render: 'x', element: { type: 'plain_text_input', actionId: 'a' } }])
		).toBe(0);
	});

	it('does not count a conditional nested in a conditional, which is not rendered', () => {
		const nested = {
			type: 'conditional',
			render: [{ type: 'conditional', render: [input({ type: 'plain_text_input', actionId: 'b' })] }]
		};
		expect(countImplicitSubmissionFields([input({ type: 'plain_text_input', actionId: 'a' }), nested])).toBe(1);
	});

	it('returns 0 for an empty list', () => {
		expect(countImplicitSubmissionFields([])).toBe(0);
	});

	it('ignores null and undefined entries without throwing', () => {
		expect(countImplicitSubmissionFields([null, undefined, input({ type: 'plain_text_input', actionId: 'a' })])).toBe(1);
	});

	it('ignores blocks with an unknown or missing type', () => {
		expect(
			countImplicitSubmissionFields([
				{ type: 'mystery', element: { type: 'mystery' } },
				{ blockId: 'x', element: { actionId: 'a' } },
				{ type: 'input', element: { actionId: 'a' } },
				{ type: 'input', element: null }
			])
		).toBe(0);
	});

	it('ignores non-object entries without throwing', () => {
		expect(countImplicitSubmissionFields(['text', 42, true, []])).toBe(0);
	});

	it('does not read elements of an input block as a list of fields', () => {
		expect(countImplicitSubmissionFields([{ type: 'input', elements: [{ type: 'datepicker', actionId: 'a' }] }])).toBe(0);
	});

	it('counts the element of an actions block like any other block element', () => {
		expect(countImplicitSubmissionFields([{ type: 'actions', element: { type: 'datepicker', actionId: 'a' } }])).toBe(1);
	});

	it('counts the element of a non-input block that has one', () => {
		expect(countImplicitSubmissionFields([{ type: 'custom', element: { type: 'time_picker', actionId: 'a' } }])).toBe(1);
	});

	it('tolerates null entries inside actions elements', () => {
		expect(countImplicitSubmissionFields([actions([null as unknown as object, { type: 'datepicker', actionId: 'a' }])])).toBe(1);
	});

	it('counts a single-line input inside a conditional block', () => {
		expect(
			countImplicitSubmissionFields([{ type: 'conditional', render: [input({ type: 'plain_text_input', actionId: 'a' })] }])
		).toBe(1);
	});

	it('counts a top-level input and a conditional input together', () => {
		expect(
			countImplicitSubmissionFields([
				input({ type: 'plain_text_input', actionId: 'a' }),
				{ type: 'conditional', render: [input({ type: 'plain_text_input', actionId: 'b' })] }
			])
		).toBe(2);
	});

	it.each([
		['undefined', undefined],
		['an object', { 0: input({ type: 'plain_text_input', actionId: 'a' }) }],
		['a string', 'x']
	])('counts nothing for a conditional block whose render is %s', (_, render) => {
		expect(countImplicitSubmissionFields([{ type: 'conditional', render }])).toBe(0);
	});

	it('counts both the element and the accessory of one block', () => {
		expect(
			countImplicitSubmissionFields([
				{
					type: 'section',
					element: { type: 'plain_text_input', actionId: 'a' },
					accessory: { type: 'datepicker', actionId: 'b' }
				}
			])
		).toBe(2);
	});
});

describe('countImplicitSubmissionFields with malformed or combined blocks', () => {
	const plain = { type: 'plain_text_input', actionId: 'a' };
	const date = { type: 'datepicker', actionId: 'd' };

	it.each([
		['null', null],
		['a string', 'datepicker'],
		['an object', { 0: date, length: 1 }],
		['an array-like object', { length: 1, 0: date }]
	])('counts 0 for an actions block whose elements is %s', (_, elements) => {
		expect(countImplicitSubmissionFields([{ type: 'actions', elements }])).toBe(0);
	});

	it.each([
		['null', null],
		['a string', 'datepicker']
	])('counts 0 for an accessory that is %s', (_, accessory) => {
		expect(countImplicitSubmissionFields([{ type: 'section', accessory }])).toBe(0);
	});

	it.each([
		['an element without type', { actionId: 'a' }],
		['a wrong-case type', { type: 'DatePicker' }],
		['a padded type', { type: ' datepicker ' }]
	])('does not count %s', (_, element) => {
		expect(countImplicitSubmissionFields([{ element }])).toBe(0);
	});

	it('counts element, actions elements and accessory of one block', () => {
		expect(countImplicitSubmissionFields([{ type: 'actions', element: plain, elements: [date, date], accessory: date }])).toBe(4);
	});

	it('counts the same object referenced twice as two fields', () => {
		expect(countImplicitSubmissionFields([{ element: plain, accessory: plain }])).toBe(2);
	});

	it('does not de-duplicate blocks that share an actionId', () => {
		expect(countImplicitSubmissionFields([{ element: plain }, { element: plain }])).toBe(2);
	});
});
