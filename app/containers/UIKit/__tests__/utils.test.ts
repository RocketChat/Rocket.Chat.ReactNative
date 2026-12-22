import { getInitialValue } from '../utils';
import { type IElement } from '../interfaces';

type TOption = NonNullable<IElement['initialOption']>;

const initialValues: [string, { initialValue?: string }][] = [
	['absent', {}],
	['empty', { initialValue: '' }],
	['x', { initialValue: 'x' }]
];

const initialOptions: [string, { initialOption?: TOption }][] = [
	['absent', {}],
	['empty value', { initialOption: { text: { type: 'plain_text', text: '' }, value: '' } }],
	['y', { initialOption: { text: { type: 'plain_text', text: 'y' }, value: 'y' } }],
	[
		'array',
		{
			initialOption: [{ text: { type: 'plain_text', text: 'z' }, value: 'z' }]
		}
	]
];

const initialTimes: [string, { initialTime?: string }][] = [
	['absent', {}],
	['08:15', { initialTime: '08:15' }]
];

const combos = initialValues.flatMap(([valueName, value]) =>
	initialOptions.flatMap(([optionName, option]) =>
		initialTimes.map(([timeName, time]) => [valueName, optionName, timeName, { ...value, ...option, ...time }] as const)
	)
);

const oracle = ({
	initialValue,
	initialOption,
	initialTime
}: {
	initialValue?: string;
	initialOption?: TOption;
	initialTime?: string;
}) => initialValue ?? (Array.isArray(initialOption) ? undefined : initialOption?.value) ?? initialTime;

describe('getInitialValue', () => {
	test.each(combos)('P4: initialValue %s, initialOption %s, initialTime %s', (_v, _o, _t, input) => {
		expect(getInitialValue(input as Parameters<typeof getInitialValue>[0])).toBe(oracle(input));
	});

	test('P4: an element with only initialTime seeds that time as-is, even when invalid', () => {
		expect(getInitialValue({ initialTime: '08:15' } as Parameters<typeof getInitialValue>[0])).toBe('08:15');
		expect(getInitialValue({ initialTime: '25:00' } as Parameters<typeof getInitialValue>[0])).toBe('25:00');
		expect(getInitialValue({ initialTime: '' } as Parameters<typeof getInitialValue>[0])).toBe('');
	});

	test('P4: elements without initialTime seed exactly as before', () => {
		expect(getInitialValue({})).toBeUndefined();
		expect(getInitialValue({ initialValue: 'v' })).toBe('v');
		expect(
			getInitialValue({
				initialOption: { text: { type: 'plain_text', text: 'o' }, value: 'o' }
			})
		).toBe('o');
	});
});
