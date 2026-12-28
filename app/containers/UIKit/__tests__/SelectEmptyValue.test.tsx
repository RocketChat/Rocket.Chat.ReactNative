import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Select } from '../Select';
import { type IText, type Option } from '../interfaces';

const options: Option[] = [
	{ text: { type: 'plain_text', text: 'None' }, value: '' },
	{ text: { type: 'plain_text', text: 'Alpha' }, value: 'a' }
];

const placeholder: IText = { type: 'plain_text', text: 'Pick one' };

const pick = async (value: string | null, index: number) => {
	if (!screen.queryByTestId('ios_picker')) {
		await act(() => fireEvent.press(screen.getByTestId('ios_touchable_wrapper')));
	}
	await act(() => fireEvent(screen.getByTestId('ios_picker'), 'onValueChange', value, index));
};

describe('UIKit Select with an empty string option', () => {
	test('sends the placeholder pick that follows a pick of the empty string option', async () => {
		const onChange = jest.fn().mockResolvedValue(true);
		render(<Select options={options} placeholder={placeholder} onChange={onChange} loading={false} value={[]} />);

		await pick('', 1);
		await pick(null, 0);

		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenNthCalledWith(1, { value: '' });
		expect(onChange).toHaveBeenNthCalledWith(2, { value: null });
		expect(screen.getByTestId('text_input')).toHaveProp('value', 'Pick one');
	});
});
