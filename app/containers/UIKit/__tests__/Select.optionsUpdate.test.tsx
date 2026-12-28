import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { Select } from '../Select';
import { type IText, type Option } from '../interfaces';

const opt = (value: string, text: string): Option => ({
	text: { type: 'plain_text', text },
	value
});

const A = opt('a', 'Alpha');
const B = opt('b', 'Beta');
const C = opt('c', 'Gamma');
const D = opt('d', 'Delta');

const placeholder: IText = { type: 'plain_text', text: 'Pick one' };

const pick = async (value: string | null, index: number) => {
	if (!screen.queryByTestId('ios_picker')) {
		await act(() => fireEvent.press(screen.getByTestId('ios_touchable_wrapper')));
	}
	await act(() => fireEvent(screen.getByTestId('ios_picker'), 'onValueChange', value, index));
};

const renderSelect = (onChange: jest.Mock, options: Option[], value: string | [] = [], ph: IText | undefined = placeholder) => {
	const ui = (opts: Option[], p: IText | undefined = ph) => (
		<Select options={opts} placeholder={p} onChange={onChange} loading={false} value={value} />
	);
	const utils = render(ui(options));
	return {
		...utils,
		update: (opts: Option[], p: IText | undefined = ph) => utils.rerender(ui(opts, p))
	};
};

describe('UIKit Select options update', () => {
	test('AC1: changing options with a placeholder and a selection does not send an action', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], 'a');

		update([B, C]);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test('AC2: changing options without a placeholder does not send an action', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], 'a', undefined);

		update([B, C], undefined);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test('AC3: changing options while the selected option stays does not send an action', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], 'a');

		update([A, C]);

		expect(onChange).toHaveBeenCalledTimes(0);
		expect(screen.getByTestId('text_input')).toHaveProp('value', 'Alpha');
	});

	test('AC4: changing options with nothing selected does not send an action', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], []);

		update([C, D]);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test('AC5: a pick after an options change sends exactly one action and shows its label', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], 'a');

		update([B, C]);
		await pick('c', 2);

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'c' });
		expect(screen.getByTestId('text_input')).toHaveProp('value', 'Gamma');
	});

	test('AC6: one pick sends one action even when every action replaces the options', async () => {
		let counter = 0;
		const onChange = jest.fn();
		const Harness = () => {
			const [options, setOptions] = useState<Option[]>([A, B]);
			return (
				<Select
					options={options}
					placeholder={placeholder}
					onChange={(arg: unknown) => {
						onChange(arg);
						counter += 1;
						setOptions([opt('a', 'Alpha'), opt(`n${counter}`, `New ${counter}`)]);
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
		await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'b' });
	});

	test('edge: placeholder label equal to an option label, options change, no action', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const same: IText = { type: 'plain_text', text: 'Beta' };
		const { update } = renderSelect(onChange, [A, B], 'a', same);

		update([B, C], same);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test.each([
		['with a placeholder', placeholder],
		['without a placeholder', undefined]
	])('edge: options become empty %s and then return, no action', (_name, ph) => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], 'a', ph);

		update([], ph);
		update([A, B], ph);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test('edge: several consecutive option updates with no user input send no action', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], 'b');

		update([B, C]);
		update([C, D]);
		update([D]);
		update([A, B, C, D]);
		update([C, A]);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test('edge: selected option removed and restored later sends no action and shows its label', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		const { update } = renderSelect(onChange, [A, B], 'a');

		update([B, C]);
		update([A, C]);

		expect(onChange).toHaveBeenCalledTimes(0);
		expect(screen.getByTestId('text_input')).toHaveProp('value', 'Alpha');
	});
});
