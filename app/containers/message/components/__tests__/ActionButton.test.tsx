import { screen, userEvent } from '@testing-library/react-native';

import { ActionButton, ActionButtonText } from '../ActionButton';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { renderWithMessageProviders } from '~/containers/message/__tests__/testHelpers';
import { type TAnyMessageModel } from '~/definitions/IMessage';

const item = { id: 'message-id', msg: 'hello' } as unknown as TAnyMessageModel;

const renderActionButton = () => {
	const onMessageLongPress = jest.fn();
	const onPress = jest.fn();
	renderWithMessageProviders(
		<MessageProvider item={item} onLongPress={onMessageLongPress}>
			<ActionButton testID='action-button' onPress={onPress}>
				<ActionButtonText>View thread</ActionButtonText>
			</ActionButton>
		</MessageProvider>
	);
	return { onMessageLongPress, onPress };
};

describe('ActionButton', () => {
	it('opens the message actions on long press', async () => {
		const { onMessageLongPress, onPress } = renderActionButton();

		await userEvent.setup().longPress(screen.getByTestId('action-button'));

		expect(onMessageLongPress).toHaveBeenCalledWith(item);
		expect(onPress).not.toHaveBeenCalled();
	});

	it('runs its own action on press', async () => {
		const { onMessageLongPress, onPress } = renderActionButton();

		await userEvent.setup().press(screen.getByTestId('action-button'));

		expect(onPress).toHaveBeenCalledTimes(1);
		expect(onMessageLongPress).not.toHaveBeenCalled();
	});
});
