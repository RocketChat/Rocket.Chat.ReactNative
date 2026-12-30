import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Select } from '../Select';
import { type IText, type Option } from '../interfaces';

const RUNS = 300;
const MAX_STEPS = 10;

const LABELS: Record<string, string> = {
	a: 'Alpha',
	b: 'Beta',
	c: 'Gamma',
	d: 'Delta'
};
const KEYS = Object.keys(LABELS);

const mulberry32 = (seed: number) => () => {
	seed |= 0;
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Update = { kind: 'update'; keys: string[]; placeholder: string | null };
type Pick = { kind: 'pick'; entry: number };
type Step = Update | Pick;

const toOptions = (keys: string[]): Option[] =>
	keys.map(k => ({
		text: { type: 'plain_text', text: LABELS[k] },
		value: k
	}));
const toPlaceholder = (text: string | null): IText | undefined => (text === null ? undefined : { type: 'plain_text', text });

const describeStep = (s: Step) =>
	s.kind === 'update' ? `update([${s.keys.join(',')}], ph=${JSON.stringify(s.placeholder)})` : `pick(entry ${s.entry})`;

const generate = (rand: () => number) => {
	const int = (n: number) => Math.floor(rand() * n);
	const initial = (['[]', 'a', 'b', 'x'] as const)[int(4)];
	const initialValue: string | [] = initial === '[]' ? [] : initial;
	const makeUpdate = (): Update => {
		const keys = KEYS.filter(() => rand() < 0.5);
		for (let i = keys.length - 1; i > 0; i--) {
			const j = int(i + 1);
			[keys[i], keys[j]] = [keys[j], keys[i]];
		}
		let placeholder: string | null = null;
		if (rand() < 0.7) {
			placeholder = keys.length && rand() < 0.3 ? LABELS[keys[int(keys.length)]] : 'Pick one';
		}
		return { kind: 'update', keys, placeholder };
	};
	const steps: Step[] = [];
	const first = makeUpdate();
	const n = 1 + int(MAX_STEPS);
	// the initial render state is the first update, applied at mount
	for (let i = 0; i < n; i++) steps.push(rand() < 0.5 ? makeUpdate() : { kind: 'pick', entry: int(8) });
	return { initialValue, first, steps };
};

const pickEntry = async (value: string | null, index: number) => {
	if (!screen.queryByTestId('ios_picker')) {
		await act(() => fireEvent.press(screen.getByTestId('ios_touchable_wrapper')));
	}
	await act(() => fireEvent(screen.getByTestId('ios_picker'), 'onValueChange', value, index));
};

describe('UIKit Select options update (property)', () => {
	test(`options updates never send actions; each differing pick sends exactly one (${RUNS} sequences)`, async () => {
		for (let run = 0; run < RUNS; run++) {
			const seed = 1000 + run;
			const { initialValue, first, steps } = generate(mulberry32(seed));
			const onChange = jest.fn().mockResolvedValue(true);
			const ui = (u: Update) => (
				<Select
					options={toOptions(u.keys)}
					placeholder={toPlaceholder(u.placeholder)}
					onChange={onChange}
					loading={false}
					value={initialValue}
				/>
			);
			const { rerender, unmount } = render(ui(first));
			const expected: { value: string | null }[] = [];
			const log = [`initial=${JSON.stringify(initialValue)}`, describeStep(first)];
			let current = first;
			const fail = (reason: string) =>
				`${reason}\nseed=${seed}\nsteps=${log.join(' -> ')}\nexpected=${JSON.stringify(expected)}\nactual=${JSON.stringify(
					onChange.mock.calls.map(c => c[0])
				)}`;

			for (const step of steps) {
				if (step.kind === 'update') {
					log.push(describeStep(step));
					rerender(ui(step));
					current = step;
				} else {
					const optionLabels = current.keys.map(k => LABELS[k]);
					const phShown = current.placeholder !== null && !optionLabels.includes(current.placeholder);
					const entries: { value: string | null; label: string }[] = [
						...(phShown ? [{ value: null, label: current.placeholder as string }] : []),
						...current.keys.map(k => ({ value: k, label: LABELS[k] }))
					];
					if (!entries.length) continue;
					const index = step.entry % entries.length;
					const entry = entries[index];
					const shown = screen.getByTestId('text_input').props.value;
					log.push(`pick(${JSON.stringify(entry.value)} idx ${index}, shown=${JSON.stringify(shown)})`);
					if (entry.label !== shown) expected.push({ value: entry.value });
					await pickEntry(entry.value, index);
				}
				if (onChange.mock.calls.length !== expected.length) {
					throw new Error(fail('onChange call count differs from the number of differing picks'));
				}
			}
			const actual = onChange.mock.calls.map(c => c[0]);
			if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(fail('onChange calls differ'));
			unmount();
		}
	}, 120000);
});
