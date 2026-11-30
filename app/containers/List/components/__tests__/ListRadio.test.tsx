import { fireEvent, render, screen } from '@testing-library/react-native';

import ListRadio from '../ListRadio';
import { haptics } from '~/lib/methods/helpers/haptics';

jest.mock('~/lib/methods/helpers/haptics');

describe('ListRadio', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('plays the selection haptic when choosing an unselected option', async () => {
		const onPress = jest.fn();
		await render(
			<ListRadio title='Dark' translateTitle={false} value='dark' isSelected={false} onPress={onPress} testID='radio' />
		);

		fireEvent.press(screen.getByTestId('radio'));

		expect(haptics.selection).toHaveBeenCalledTimes(1);
		expect(onPress).toHaveBeenCalledTimes(1);
	});

	it('plays no haptic when pressing the option already selected', async () => {
		const onPress = jest.fn();
		await render(<ListRadio title='Dark' translateTitle={false} value='dark' isSelected onPress={onPress} testID='radio' />);

		fireEvent.press(screen.getByTestId('radio'));

		expect(haptics.selection).not.toHaveBeenCalled();
		expect(onPress).toHaveBeenCalledTimes(1);
	});
});
