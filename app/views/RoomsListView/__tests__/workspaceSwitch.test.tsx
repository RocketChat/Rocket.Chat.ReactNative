import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text as MockText } from 'react-native';
import { Provider } from 'react-redux';
import { BehaviorSubject as MockBehaviorSubject } from 'rxjs';

import { selectServerRequest } from '~/actions/server';
import { initStore } from '~/lib/store/auxStore';
import { mockedStore } from '~/reducers/mockedStore';
import RoomsListView from '..';
import ServersList from '../components/ServersList';

const PREVIOUS_SERVER = 'https://previous.rocket.chat';
const SELECTED_SERVER = 'https://selected.rocket.chat';

const mockOpenDatabase = (roomName: string) => ({
	get: () => ({
		query: () => ({
			observeWithColumns: () => new MockBehaviorSubject([{ rid: roomName, name: roomName, t: 'c' }])
		})
	})
});

const mockWorkspaceDatabase = {
	active: mockOpenDatabase('previous-room'),
	activeServer: 'https://previous.rocket.chat',
	listeners: new Set<() => void>()
};

jest.mock('~/lib/database', () => ({
	get active() {
		return mockWorkspaceDatabase.active;
	},
	get activeServer() {
		return mockWorkspaceDatabase.activeServer;
	},
	subscribeToActiveDB: (listener: () => void) => {
		mockWorkspaceDatabase.listeners.add(listener);
		return () => mockWorkspaceDatabase.listeners.delete(listener);
	},
	servers: {
		get: () => ({
			query: () => ({
				observeWithColumns: () =>
					new MockBehaviorSubject([{ id: 'https://selected.rocket.chat', name: 'Selected', version: '8.0.0' }])
			})
		})
	}
}));

jest.mock('~/lib/methods/userPreferences', () => ({
	...jest.requireActual('~/lib/methods/userPreferences'),
	__esModule: true,
	default: { ...jest.requireActual('~/lib/methods/userPreferences').default, getString: () => 'user-id' }
}));
jest.mock('~/lib/methods/helpers/localAuthentication', () => ({ localAuthenticate: () => Promise.resolve() }));
jest.mock('~/lib/methods/logout', () => ({ removeServer: jest.fn() }));
jest.mock('../hooks/useHeader', () => ({ useHeader: jest.fn() }));
jest.mock('../hooks/useWarmUpMessageBlocks', () => ({ useWarmUpMessageBlocks: jest.fn() }));
jest.mock('../components/ListHeader', () => () => null);
jest.mock('~/containers/RoomItem', () => ({ item }: { item: { name: string } }) => <MockText>{item.name}</MockText>);

const openWorkspaceDatabase = (server: string, roomName: string) => {
	mockWorkspaceDatabase.active = mockOpenDatabase(roomName);
	mockWorkspaceDatabase.activeServer = server;
	mockWorkspaceDatabase.listeners.forEach(listener => listener());
};

const flush = () => act(() => Promise.resolve());

describe('RoomsListView — switching workspace', () => {
	it('shows only the stored rooms of the selected workspace, before its server answers', async () => {
		initStore(mockedStore);
		mockedStore.dispatch(selectServerRequest(PREVIOUS_SERVER, '8.0.0'));
		render(
			<Provider store={mockedStore}>
				<ServersList />
				<RoomsListView />
			</Provider>
		);
		await flush();
		expect(screen.getByText('previous-room')).toBeOnTheScreen();

		fireEvent.press(screen.getByTestId(`server-item-${SELECTED_SERVER}`));
		await flush();
		expect(mockedStore.getState().server.server).toBe(SELECTED_SERVER);
		expect(screen.queryByText('previous-room')).toBeNull();

		act(() => openWorkspaceDatabase(SELECTED_SERVER, 'selected-room'));
		await flush();
		expect(mockedStore.getState().server.loading).toBe(true);
		expect(screen.getByText('selected-room')).toBeOnTheScreen();
		expect(screen.queryByText('previous-room')).toBeNull();
	});
});
