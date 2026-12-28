import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import Touch from '../Touch';

jest.mock('react-native-external-keyboard', () => {
	const { View } = require('react-native');
	return {
		withKeyboardFocus:
			(Component: any) =>
			({ testID, onPress, children }: any) => (
				<View testID='keyboard-focus'>
					<Component testID={testID} onPress={onPress}>
						{children}
					</Component>
				</View>
			)
	};
});

const renderTouch = (keyboardFocusable?: boolean) =>
	render(
		<Touch testID='touch' keyboardFocusable={keyboardFocusable} onPress={jest.fn()}>
			<Text>Open</Text>
		</Touch>
	);

it('is keyboard focusable by default', () => {
	renderTouch();
	expect(screen.getByTestId('keyboard-focus')).toBeOnTheScreen();
});

it('skips keyboard focus when the caller turns it off', () => {
	renderTouch(false);
	expect(screen.queryByTestId('keyboard-focus')).not.toBeOnTheScreen();
	expect(screen.getByTestId('touch')).toBeOnTheScreen();
});
