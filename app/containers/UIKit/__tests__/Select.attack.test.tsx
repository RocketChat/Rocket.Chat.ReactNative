import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { Select } from '../Select';
import { type IText, type Option } from '../interfaces';

const opt = (value: string, text: string): Option => ({ text: { type: 'plain_text', text }, value });
const ph = (text: string): IText => ({ type: 'plain_text', text });

const A = opt('a', 'Alpha');
const B = opt('b', 'Beta');
const C = opt('c', 'Gamma');
const D = opt('d', 'Delta');
const PH = ph('Pick one');

const pick = async (value: string | null, index: number) => {
	if (!screen.queryByTestId('ios_picker')) {
		await act(() => fireEvent.press(screen.getByTestId('ios_touchable_wrapper')));
	}
	await act(() => fireEvent(screen.getByTestId('ios_picker'), 'onValueChange', value, index));
};

type Props = {
	options: Option[];
	placeholder?: IText;
	loading?: boolean;
	disabled?: boolean;
	value?: string | [];
	onChange: jest.Mock;
};

const mount = (initial: Props) => {
	const ui = (p: Props) => (
		<Select
			options={p.options}
			placeholder={p.placeholder}
			loading={!!p.loading}
			disabled={p.disabled}
			value={p.value ?? []}
			onChange={p.onChange}
		/>
	);
	const utils = render(ui(initial));
	let current = initial;
	return {
		...utils,
		update: (patch: Partial<Props>) => {
			current = { ...current, ...patch };
			utils.rerender(ui(current));
		}
	};
};

const label = () => screen.getByTestId('text_input').props.value;
const mk = () => jest.fn().mockResolvedValue(true);

describe('Select attack (iOS)', () => {
	test('P1: empty-string option value, options change, no action', () => {
		const onChange = mk();
		const E = opt('', 'None');
		const { update } = mount({ options: [E, A], placeholder: PH, value: '', onChange });
		update({ options: [A, E, B] });
		update({ options: [B] });
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P2: picking an empty-string option after an update sends { value: "" }', async () => {
		const onChange = mk();
		const E = opt('', 'None');
		const { update } = mount({ options: [A, B], placeholder: PH, onChange });
		await pick('a', 1);
		update({ options: [E, B] });
		await pick('', 1);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: '' });
		expect(label()).toBe('None');
	});

	test('P2: no placeholder, empty-string option first, then pick another and back', async () => {
		const onChange = mk();
		const E = opt('', 'None');
		mount({ options: [E, A], onChange });
		await pick('a', 1);
		await pick('', 0);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: '' });
	});

	test('P1: duplicate values, options change, no action', () => {
		const onChange = mk();
		const { update } = mount({ options: [opt('x', 'One'), opt('x', 'Two')], placeholder: PH, onChange });
		update({ options: [opt('x', 'One'), opt('x', 'Two'), A] });
		update({ options: [opt('x', 'Two'), opt('x', 'One')] });
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P2: picking the second of two options sharing a value sends one action', async () => {
		const onChange = mk();
		mount({ options: [opt('x', 'One'), opt('x', 'Two')], placeholder: PH, onChange });
		await pick('x', 2);
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith({ value: 'x' });
	});

	test('P1: option label equal to placeholder text hides the placeholder; toggling it never acts', () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: ph('Beta'), onChange });
		update({ options: [A, C] });
		update({ options: [A, B] });
		update({ options: [B, A] });
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P2: pick after the placeholder gets hidden by a label collision', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, C], placeholder: ph('Beta'), onChange });
		update({ options: [A, B] });
		await pick('b', 1);
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith({ value: 'b' });
		expect(label()).toBe('Beta');
	});

	test('P1/P2: placeholder appears, pick, placeholder disappears, pick the first shown', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], onChange });
		update({ placeholder: PH });
		await pick('b', 2);
		update({ placeholder: undefined });
		expect(onChange).toHaveBeenCalledTimes(1);
		await pick('a', 0);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: 'a' });
	});

	test('P2: placeholder disappears after picking the placeholder (null), then pick the first option', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, onChange });
		await pick('a', 1);
		await pick(null, 0);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: null });
		update({ placeholder: undefined });
		expect(onChange).toHaveBeenCalledTimes(2);
		await pick('b', 1);
		expect(onChange).toHaveBeenCalledTimes(3);
		expect(onChange).toHaveBeenNthCalledWith(3, { value: 'b' });
	});

	test('P1: placeholder renamed, removed and added with a selection', () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, value: 'a', onChange });
		update({ placeholder: ph('Other') });
		update({ placeholder: undefined });
		update({ placeholder: PH });
		update({ placeholder: ph('') });
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P2: pick the placeholder after an option and after a rename sends null', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, onChange });
		await pick('b', 2);
		update({ placeholder: ph('Choose') });
		await pick(null, 0);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: null });
		expect(label()).toBe('Choose');
	});

	test('P1: loading and disabled toggles never act', () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, value: 'a', onChange });
		update({ loading: true });
		update({ disabled: true });
		update({ loading: false, disabled: false });
		update({ loading: true, options: [C] });
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P1: value prop changing after mount is ignored and never acts', () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, value: 'a', onChange });
		update({ value: 'b' });
		update({ value: [] });
		expect(onChange).not.toHaveBeenCalled();
		expect(label()).toBe('Alpha');
	});

	test('P1/P2: onChange identity changing routes the pick to the latest handler once', async () => {
		const first = mk();
		const second = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, onChange: first });
		update({ onChange: second });
		await pick('a', 1);
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(1);
		expect(second).toHaveBeenCalledWith({ value: 'a' });
	});

	test('P2: pick, remove picked option, pick the first entry now shown below the current one', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B, C], placeholder: PH, onChange });
		await pick('b', 2);
		update({ options: [A, C] });
		expect(onChange).toHaveBeenCalledTimes(1);
		await pick('a', 1);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: 'a' });
	});

	test('P2: pick, remove picked option without placeholder, pick the entry now first', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B, C], onChange });
		await pick('b', 1);
		update({ options: [C, A] });
		expect(onChange).toHaveBeenCalledTimes(1);
		await pick('a', 1);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: 'a' });
		await pick('c', 0);
		expect(onChange).toHaveBeenCalledTimes(3);
		expect(onChange).toHaveBeenNthCalledWith(3, { value: 'c' });
	});

	test('P2: re-picking the entry that fell back to first after its option was removed', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, onChange });
		await pick('b', 2);
		update({ options: [A] });
		update({ options: [B, A] });
		expect(onChange).toHaveBeenCalledTimes(1);
		await pick('a', 2);
		expect(onChange).toHaveBeenCalledTimes(2);
	});

	test('P1/P2: options to [] and back, pick after', async () => {
		const onChange = mk();
		const { update } = mount({ options: [A, B], placeholder: PH, onChange });
		await pick('a', 1);
		update({ options: [] });
		update({ options: [A, B] });
		expect(onChange).toHaveBeenCalledTimes(1);
		await pick('b', 2);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: 'b' });
	});

	test('P1/P2: options [] with no placeholder, then options, then pick', async () => {
		const onChange = mk();
		const { update } = mount({ options: [], onChange });
		update({ options: [A, B] });
		expect(onChange).not.toHaveBeenCalled();
		await pick('b', 1);
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith({ value: 'b' });
	});

	test('P2/P4: unicode and very long labels', async () => {
		const onChange = mk();
		const long = 'L'.repeat(5000);
		const U = opt('u', '日本語 🚀 émoji');
		const Lg = opt('l', long);
		const { update } = mount({ options: [U], placeholder: PH, onChange });
		update({ options: [U, Lg] });
		expect(onChange).not.toHaveBeenCalled();
		await pick('l', 2);
		expect(onChange).toHaveBeenCalledWith({ value: 'l' });
		expect(label()).toBe(long);
		await pick('u', 1);
		expect(label()).toBe('日本語 🚀 émoji');
		expect(onChange).toHaveBeenCalledTimes(2);
	});

	test('P1: placeholder text equal to a long option label that changes', () => {
		const onChange = mk();
		const { update } = mount({ options: [A], placeholder: ph('Same'), onChange });
		update({ options: [opt('s', 'Same')] });
		update({ options: [opt('s', 'Same2')] });
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P4: no action on mount in many configurations', () => {
		const configs: Props[] = [
			{ options: [A, B], placeholder: PH, onChange: mk() },
			{ options: [A, B], onChange: mk() },
			{ options: [], onChange: mk() },
			{ options: [opt('', 'None')], placeholder: PH, value: '', onChange: mk() },
			{ options: [A, B], placeholder: ph('Alpha'), value: 'zzz', onChange: mk() },
			{ options: [A, B], placeholder: PH, value: 'b', onChange: mk() }
		];
		configs.forEach(c => {
			const { unmount } = mount(c);
			expect(c.onChange).not.toHaveBeenCalled();
			unmount();
		});
	});

	test('P3: loop harness, pick then answer with new options each time, repeated picks stay 1 each', async () => {
		let counter = 0;
		const onChange = jest.fn();
		const Harness = ({ withPh }: { withPh: boolean }) => {
			const [options, setOptions] = useState<Option[]>([A, B]);
			return (
				<Select
					options={options}
					placeholder={withPh ? PH : undefined}
					onChange={(arg: unknown) => {
						onChange(arg);
						counter += 1;
						setOptions([opt(`n${counter}`, `New ${counter}`), B, A]);
						return Promise.resolve(true);
					}}
					loading={false}
					value={[]}
				/>
			);
		};
		render(<Harness withPh={false} />);
		await pick('b', 1);
		await act(async () => {
			await new Promise(resolve => setTimeout(resolve, 50));
		});
		await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
		await pick('a', 2);
		await act(async () => {
			await new Promise(resolve => setTimeout(resolve, 50));
		});
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: 'a' });
	});

	test('P3: loop harness where the answer renames the placeholder and drops the picked option', async () => {
		let counter = 0;
		const onChange = jest.fn();
		const Harness = () => {
			const [state, setState] = useState<{ o: Option[]; p: IText }>({ o: [A, B, C], p: PH });
			return (
				<Select
					options={state.o}
					placeholder={state.p}
					onChange={(arg: unknown) => {
						onChange(arg);
						counter += 1;
						setState({ o: [A, C, D].filter((_, i) => i !== counter % 3), p: ph(`P${counter}`) });
						return Promise.resolve(true);
					}}
					loading={false}
					value={[]}
				/>
			);
		};
		render(<Harness />);
		await pick('b', 2);
		await act(async () => {
			await new Promise(resolve => setTimeout(resolve, 50));
		});
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'b' });
	});

	test('P1: disabled select cannot be opened, so no action', async () => {
		const onChange = mk();
		mount({ options: [A, B], placeholder: PH, disabled: true, onChange });
		await act(() => fireEvent.press(screen.getByTestId('ios_touchable_wrapper')));
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P2: duplicate values, picking the second entry when the first is on screen is not a change', async () => {
		const onChange = mk();
		mount({ options: [opt('x', 'One'), opt('x', 'Two'), A], onChange });
		await pick('x', 1);
		expect(onChange).not.toHaveBeenCalled();
	});

	test('P2: duplicate values, pick other, pick back a duplicate entry sends once', async () => {
		const onChange = mk();
		mount({ options: [opt('x', 'One'), opt('x', 'Two'), A], placeholder: PH, onChange });
		await pick('a', 3);
		await pick('x', 2);
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(2, { value: 'x' });
	});

	test('P1/P2/P4: seeded random walk over updates and picks against a model', async () => {
		const pool = [A, B, C, D, opt('', 'None'), opt('e', 'Epsilon')];
		const phs: (IText | undefined)[] = [undefined, PH, ph('Alpha'), ph('Choose'), ph('None')];
		let seed = 20260101;
		const rnd = (n: number) => {
			seed = (seed * 1664525 + 1013904223) % 4294967296;
			return seed % n;
		};
		for (let run = 0; run < 25; run++) {
			const onChange = mk();
			let options = pool.filter(() => rnd(2) === 1);
			let placeholder = phs[rnd(phs.length)];
			const { update, unmount } = mount({ options, placeholder, onChange });
			for (let step = 0; step < 15; step++) {
				const before = onChange.mock.calls.length;
				if (rnd(3) > 0) {
					options = pool.filter(() => rnd(2) === 1).sort(() => rnd(3) - 1);
					if (rnd(2) === 0) placeholder = phs[rnd(phs.length)];
					update({ options, placeholder });
					expect(onChange.mock.calls.length).toBe(before);
				} else {
					const hidden = placeholder && options.some(o => o.text.text === placeholder!.text);
					const list: { label: string; value: string | null }[] = [
						...(placeholder && !hidden ? [{ label: placeholder.text, value: null }] : []),
						...options.map(o => ({ label: o.text.text, value: o.value }))
					];
					if (!list.length) continue;
					const shown = list.find(i => i.label === label()) ?? list[0];
					const idx = rnd(list.length);
					const target = list[idx];
					await pick(target.value, idx);
					const expected = target.value === shown.value ? 0 : 1;
					expect({ run, step, calls: onChange.mock.calls.length - before }).toEqual({ run, step, calls: expected });
					if (expected) {
						expect(onChange).toHaveBeenLastCalledWith({ value: target.value });
						expect(label()).toBe(target.label);
					}
				}
			}
			unmount();
		}
	});
});
