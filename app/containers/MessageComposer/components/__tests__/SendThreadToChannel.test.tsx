import { fireEvent, render, screen } from '@testing-library/react-native';
import { getContrast } from 'color2k';

import { SendThreadToChannel } from '../SendThreadToChannel';
import { ComposerProvider } from '../../ComposerStore';
import { MessageComposerProvider } from '../../context';
import { type IApplicationState } from '~/definitions/redux';
import { colors } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';

jest.mock('../../hooks/useEmojiKeyboard', () => ({ useEmojiKeyboard: () => ({ showEmojiSearchbar: false }) }));
jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: (selector: (state: Partial<IApplicationState>) => unknown) =>
		selector({ login: { user: { alsoSendThreadToChannel: 'never' } }, server: { version: '7.0.0' } } as IApplicationState)
}));

it('keeps the checked Send to channel icon visible in T3 Chat dark', () => {
	const palette = colors['t3-chat-dark'];
	render(
		<ThemeContext.Provider value={{ theme: 't3-chat-dark', colors: palette }}>
			<ComposerProvider roomTitle='general' tmid='thread'>
				<MessageComposerProvider>
					<SendThreadToChannel />
				</MessageComposerProvider>
			</ComposerProvider>
		</ThemeContext.Provider>
	);

	fireEvent.press(screen.getByTestId('message-composer-send-to-channel'));
	const checkbox = screen.UNSAFE_getByProps({ name: 'checkbox-checked' });
	expect(getContrast(checkbox.props.color, palette.surfaceLight)).toBeGreaterThanOrEqual(3);
});
