import { getInitialValue } from '../utils';

type TSeed = Parameters<typeof getInitialValue>[0];

const option = (value: string) => ({ text: { type: 'plain_text' as const, text: value }, value });

const rows: [string, TSeed, string | undefined][] = [
	[
		'initialValue wins over initialOption and initialTime',
		{ initialValue: 'x', initialOption: option('y'), initialTime: '08:15' },
		'x'
	],
	['an empty initialValue still wins', { initialValue: '', initialOption: option('y') }, ''],
	['initialOption wins over initialTime', { initialOption: option('y'), initialTime: '08:15' }, 'y'],
	['an array initialOption falls through to initialTime', { initialOption: [option('z')], initialTime: '08:15' }, '08:15'],
	['initialTime alone is seeded as-is, even when invalid', { initialTime: '25:00' }, '25:00'],
	['an empty initialTime is seeded', { initialTime: '' }, ''],
	['nothing set gives undefined', {}, undefined]
];

describe('getInitialValue', () => {
	test.each(rows)('%s', (_name, seed, expected) => {
		expect(getInitialValue(seed)).toBe(expected);
	});
});
