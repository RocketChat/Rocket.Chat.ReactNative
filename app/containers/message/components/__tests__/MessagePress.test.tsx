import { Text } from 'react-native';
import { render, screen, userEvent } from '@testing-library/react-native';

import Touch from '../Touchable/Touch';

const renderMessage = (disabled = false) => {
	const onPress = jest.fn();
	const onLongPress = jest.fn();
	render(
		<Touch
			accessibilityRole='button'
			accessibilityLabel='Message'
			onPress={onPress}
			onLongPress={onLongPress}
			disabled={disabled}>
			<Text>Update</Text>
		</Touch>
	);
	return { button: screen.getByRole('button', { name: 'Message' }), onPress, onLongPress };
};

it('keeps message actions separate from a normal tap', async () => {
	const user = userEvent.setup();
	const { button, onPress, onLongPress } = renderMessage();
	await user.press(button);
	expect(onPress).toHaveBeenCalledTimes(1);
	expect(onLongPress).not.toHaveBeenCalled();
	await user.longPress(button);
	expect(onLongPress).toHaveBeenCalledTimes(1);
	expect(onPress).toHaveBeenCalledTimes(1);
});

it('disables both tap and long press for an unavailable message', async () => {
	const user = userEvent.setup();
	const { button, onPress, onLongPress } = renderMessage(true);
	expect(button).toBeDisabled();
	await user.press(button);
	await user.longPress(button);
	expect(onPress).not.toHaveBeenCalled();
	expect(onLongPress).not.toHaveBeenCalled();
});
