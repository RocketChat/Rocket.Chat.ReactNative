import { Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';

import { isExternalKeyboardConnected, subscribeExternalKeyboard } from '~/lib/methods/helpers/externalInput';
import { A11yGateProvider, useA11yGate } from '../A11yGate';

jest.mock('~/lib/methods/helpers/externalInput', () => ({
	isExternalKeyboardConnected: jest.fn(() => false),
	subscribeExternalKeyboard: jest.fn(() => () => {})
}));

const Gate = () => <Text>{useA11yGate() ? 'on' : 'off'}</Text>;

it('turns on for message rows when a keyboard connects while the room is open', () => {
	render(
		<A11yGateProvider>
			<Gate />
		</A11yGateProvider>
	);
	expect(screen.getByText('off')).toBeTruthy();

	jest.mocked(isExternalKeyboardConnected).mockReturnValue(true);
	act(() => {
		jest.mocked(subscribeExternalKeyboard).mock.calls.forEach(([onChange]) => onChange());
	});
	expect(screen.getByText('on')).toBeTruthy();
});
