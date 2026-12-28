import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Select } from '../Select';

const options = [
	{ text: { type: 'plain_text', text: 'Alpha' }, value: 'a' },
	{ text: { type: 'plain_text', text: 'Beta' }, value: 'b' },
	{ text: { type: 'plain_text', text: 'Gamma' }, value: 'c' }
];

const placeholder = { type: 'plain_text', text: 'Pick one' } as const;

const pick = async (value: string | null, index: number) => {
	if (!screen.queryByTestId('ios_picker')) {
		await act(() => fireEvent.press(screen.getByTestId('ios_touchable_wrapper')));
	}
	await act(() => fireEvent(screen.getByTestId('ios_picker'), 'onValueChange', value, index));
};

describe('UIKit Select', () => {
	test('does not send an action on mount', () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test('sends one action when the user picks an option', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('a', 1);

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'a' });
	});

	test('sends one action per pick, in the order the options were picked', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('a', 1);
		await pick('b', 2);

		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'a' });
		expect(onChange).toHaveBeenNthCalledWith(2, { value: 'b' });
	});

	test('shows the label of the picked option in the input', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('a', 1);

		expect(screen.getByTestId('text_input')).toHaveProp('value', 'Alpha');
	});

	test('sends one action when the user picks a different option than the prefilled value', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value='a' />);

		await pick('b', 2);

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'b' });
	});

	test('sends one action per pick when there is no prefilled value', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('c', 3);

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'c' });
	});

	test('sends a second action with a null value when the user picks the placeholder after an option', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('a', 1);
		await pick(null, 0);

		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'a' });
		expect(onChange).toHaveBeenNthCalledWith(2, { value: null });
	});
});
