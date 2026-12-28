import { getInitialValue } from '../utils';

type TSeed = Parameters<typeof getInitialValue>[0];

const option = (value: string) => ({ text: { type: 'plain_text' as const, text: value }, value });

const rows: [string, TSeed, string | null | undefined][] = [
	[
		'initialValue wins over initialOption and initialTime',
		{ initialValue: 'x', initialOption: option('y'), initialTime: '08:15' },
		'x'
	],
	['an empty initialValue still wins', { initialValue: '', initialOption: option('y') }, ''],
	['initialOption wins over initialTime', { initialOption: option('y'), initialTime: '08:15' }, 'y'],
	['an array initialOption falls through to initialTime', { initialOption: [option('z')], initialTime: '08:15' }, '08:15'],
	['a valid initialTime alone is seeded as-is', { initialTime: '9:05:30' }, '9:05:30'],
	['an out-of-range initialTime is not seeded', { initialTime: '25:00' }, undefined],
	['a malformed initialTime is not seeded', { initialTime: '9h30' }, undefined],
	['an empty initialTime is not seeded', { initialTime: '' }, undefined],
	['nothing set gives undefined', {}, undefined],
	[
		'a null initialOption value is still seeded as null',
		{ initialOption: { ...option('y'), value: null } } as unknown as TSeed,
		null
	],
	[
		'a null initialValue with a null initialOption value is still seeded as null',
		{ initialValue: null, initialOption: { ...option('y'), value: null } } as unknown as TSeed,
		null
	]
];

describe('getInitialValue', () => {
	test.each(rows)('%s', (_name, seed, expected) => {
		expect(getInitialValue(seed)).toBe(expected);
	});
});
