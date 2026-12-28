import { render, screen } from '@testing-library/react-native';

import { BaseButton } from '../BaseButton';
import { MessageComposerProvider } from '../../../context';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);
jest.mock('~/theme', () => ({
	useTheme: () => ({ theme: 'light', colors: { buttonBackgroundPrimaryDefault: '#156FF5', fontWhite: '#FFFFFF' } })
}));
jest.mock('~/i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));

const renderSend = (variant?: 'send') =>
	render(
		<MessageComposerProvider>
			<BaseButton
				testID='send'
				accessibilityLabel='Send_message'
				icon='send-filled'
				color='#054'
				variant={variant}
				onPress={jest.fn()}
			/>
		</MessageComposerProvider>
	);

describe('BaseButton', () => {
	it('keeps the bare icon without Liquid Glass, even as the send button', () => {
		mockHasLiquidGlass = false;
		renderSend('send');

		expect(screen.getByTestId('send')).not.toHaveStyle({ backgroundColor: '#156FF5' });
	});

	it('puts the send icon on an accent circle with Liquid Glass', () => {
		mockHasLiquidGlass = true;
		renderSend('send');

		expect(screen.getByTestId('send')).toHaveStyle({ backgroundColor: '#156FF5' });
	});

	it('keeps toolbar buttons bare with Liquid Glass', () => {
		mockHasLiquidGlass = true;
		renderSend();

		expect(screen.getByTestId('send')).not.toHaveStyle({ backgroundColor: '#156FF5' });
	});
});
