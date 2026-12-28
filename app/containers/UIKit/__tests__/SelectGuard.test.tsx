import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Select } from '../Select';
import { type IText, type Option } from '../interfaces';

const options: Option[] = [
	{ text: { type: 'plain_text', text: 'Alpha' }, value: 'a' },
	{ text: { type: 'plain_text', text: 'Beta' }, value: 'b' },
	{ text: { type: 'plain_text', text: 'Gamma' }, value: 'c' }
];

const placeholder: IText = { type: 'plain_text', text: 'Pick one' };

const pick = async (value: string | null, index: number) => {
	if (!screen.queryByTestId('ios_picker')) {
		await act(() => fireEvent.press(screen.getByTestId('ios_touchable_wrapper')));
	}
	await act(() => fireEvent(screen.getByTestId('ios_picker'), 'onValueChange', value, index));
};

describe('UIKit Select pick guard', () => {
	test('sends a pick back to an earlier option after picking another one', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('a', 1);
		await pick('b', 2);
		await pick('a', 1);

		expect(onChange).toHaveBeenCalledTimes(3);
		expect(onChange).toHaveBeenNthCalledWith(3, { value: 'a' });
		expect(screen.getByTestId('text_input')).toHaveProp('value', 'Alpha');
	});

	test('sends no action when the user picks the prefilled value', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value='b' />);

		await pick('b', 2);

		expect(onChange).toHaveBeenCalledTimes(0);
	});

	test('sends one action per pick when the select has no placeholder', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} onChange={onChange} loading={false} value={[]} />);

		await pick('b', 1);

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: 'b' });
	});

	test('sends the pick of an option whose value is an empty string', async () => {
		const withEmpty: Option[] = [{ text: { type: 'plain_text', text: 'None' }, value: '' }, ...options];
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={withEmpty} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('', 1);

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: '' });
		expect(screen.getByTestId('text_input')).toHaveProp('value', 'None');
	});
});
