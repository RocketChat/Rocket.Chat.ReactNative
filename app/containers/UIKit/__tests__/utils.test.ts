import { getInitialValue } from '../utils';

const option = (value: string) => ({ text: { type: 'plain_text' as const, text: value }, value });

describe('getInitialValue', () => {
	it.each([
		['initialValue', { initialValue: 'text' }, 'text'],
		['initialDate', { initialDate: '2026-12-28' }, '2026-12-28'],
		['initialOption', { initialOption: option('a') }, 'a'],
		['initialValue over initialDate', { initialValue: 'text', initialDate: '2026-12-28' }, 'text'],
		['initialDate over initialOption', { initialDate: '2026-12-28', initialOption: option('a') }, '2026-12-28'],
		['an empty initialValue over initialDate', { initialValue: '', initialDate: '2026-12-28' }, ''],
		['an empty initialDate over initialOption', { initialDate: '', initialOption: option('a') }, ''],
		['an initialOption array', { initialOption: [option('a')] }, undefined],
		['nothing', {}, undefined]
	])('returns the value from %s', (_, element, expected) => {
		expect(getInitialValue(element)).toBe(expected);
	});
});
