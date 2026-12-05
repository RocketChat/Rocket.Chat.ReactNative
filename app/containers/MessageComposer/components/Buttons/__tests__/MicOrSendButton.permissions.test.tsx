import { Text } from 'react-native';
import { render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import { MicOrSendButton } from '../MicOrSendButton';
import { ComposerProvider } from '../../../ComposerStore';
import { MessageComposerProvider, MessageInnerContext } from '../../../context';
import { mockedStore } from '~/reducers/mockedStore';
import { selectServerRequest } from '~/actions/server';
import { setUser } from '~/actions/login';
import { setPermissions } from '~/actions/permissions';
import { addSettings } from '~/actions/settings';
import { initStore } from '~/lib/store/auxStore';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';

jest.mock('~/theme', () => ({ useTheme: () => ({ theme: 'light', colors: { strokeHighlight: '#054' } }) }));
jest.mock('~/i18n', () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/methods/helpers/openAppSettings', () => ({ openAppSettings: jest.fn() }));
jest.mock('~/lib/database/services/Subscription', () => ({ getSubscriptionByRoomId: jest.fn() }));

const mockGetSubscriptionByRoomId = getSubscriptionByRoomId as jest.Mock;

mockedStore.dispatch(selectServerRequest('https://open.rocket.chat', '6.4.0'));
// The user is not the owner anywhere: only a Subscription role can grant the permission below
mockedStore.dispatch(
	setUser({ id: 'abc', username: 'rocket.cat', name: 'Rocket Cat', roles: ['user'], settings: { preferences: {} } })
);
mockedStore.dispatch(setPermissions({ 'mobile-upload-file': ['owner'] }));
mockedStore.dispatch(addSettings({ Message_AudioRecorderEnabled: true }));
initStore(mockedStore);

const configureSubscriptionRoles = (rolesByRid: Record<string, string[]>) => {
	mockGetSubscriptionByRoomId.mockImplementation(async (rid: string) => {
		const roles = rolesByRid[rid];
		if (!roles) {
			return null;
		}
		return {
			roles,
			observe: () => ({
				subscribe: (cb: (sub: { roles: string[] }) => void) => {
					cb({ roles });
					return { unsubscribe: jest.fn() };
				}
			})
		};
	});
};

const renderComposer = (rid: string) => (
	<Provider store={mockedStore}>
		<ComposerProvider roomTitle='Rocket Chat' rid={rid} t='d'>
			<MessageComposerProvider>
				<MessageInnerContext.Provider
					value={{
						sendMessage: jest.fn(),
						onEmojiSelected: jest.fn(),
						getText: () => '',
						setInput: jest.fn(),
						closeEmojiKeyboardAndAction: jest.fn(),
						focus: jest.fn()
					}}>
					<>
						<MicOrSendButton />
						<Text testID='composer-rendered' />
					</>
				</MessageInnerContext.Provider>
			</MessageComposerProvider>
		</ComposerProvider>
	</Provider>
);

describe('MicOrSendButton when the composer changes Room', () => {
	beforeEach(() => jest.clearAllMocks());

	it('follows the Subscription roles of the current rid', async () => {
		configureSubscriptionRoles({ 'rid-owner': ['owner'], 'rid-user': ['user'] });

		const { rerender } = render(renderComposer('rid-owner'));
		expect(await screen.findByTestId('message-composer-send-audio')).toBeOnTheScreen();

		// Same composer tree, only the rid prop changes: ComposerProvider syncs it into the store
		rerender(renderComposer('rid-user'));

		await waitFor(() => expect(screen.queryByTestId('message-composer-send-audio')).toBeNull());
		expect(mockGetSubscriptionByRoomId).toHaveBeenCalledWith('rid-user');
	});

	it('renders the mic again when the composer goes back to a Room where the user is owner', async () => {
		configureSubscriptionRoles({ 'rid-owner': ['owner'], 'rid-user': ['user'] });

		const { rerender } = render(renderComposer('rid-user'));
		await waitFor(() => expect(screen.queryByTestId('message-composer-send-audio')).toBeNull());

		rerender(renderComposer('rid-owner'));

		await waitFor(() => expect(screen.getByTestId('message-composer-send-audio')).toBeOnTheScreen());
	});

	it('clears the roles when the composer has no rid', async () => {
		configureSubscriptionRoles({ 'rid-owner': ['owner'] });

		const { rerender } = render(renderComposer('rid-owner'));
		expect(await screen.findByTestId('message-composer-send-audio')).toBeOnTheScreen();

		// @ts-expect-error the composer rid is optional
		rerender(renderComposer(undefined));

		await waitFor(() => expect(screen.queryByTestId('message-composer-send-audio')).toBeNull());
	});
});
