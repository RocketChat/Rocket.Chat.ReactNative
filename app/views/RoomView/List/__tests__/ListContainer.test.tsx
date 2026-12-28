import { render, screen } from '@testing-library/react-native';
import { createStore } from 'zustand';

import { type IListProps, type RoomStore } from '~/views/RoomView/definitions';
import { RoomScreenContext } from '~/views/RoomView/stores/RoomScreenContext';
import { RoomStoreContext } from '~/views/RoomView/stores/RoomStoreContext';
import ListContainer from '..';

const latest = { id: 'latest' };
let mockRows: (typeof latest)[];
let mockHasObservedWindow = true;

jest.mock('~/containers/MessageComposer/hooks/useComposerCoveredHeight', () => ({ useComposerCoveredHeight: () => 0 }));
jest.mock('../hooks/useMessages', () => ({
	useMessages: () => [
		mockRows,
		jest.fn(),
		{ highTs: null, loadOlderMessages: jest.fn(), windowKey: 0, hasObservedWindow: mockHasObservedWindow }
	]
}));
jest.mock('../../components/MessageRow', () => ({
	MessageRow: ({ item }: { item: { id: string } }) => {
		const { Text } = require('react-native');
		return <Text>{item.id}</Text>;
	}
}));
jest.mock('../components/List', () => {
	const { FlatList } = require('react-native');
	return ({ data, renderItem }: IListProps) => <FlatList testID='room-view-messages' data={data} renderItem={renderItem} />;
});

const createRoom = () => {
	const room = { id: 'sub', rid: 'room', t: 'c', lastOpen: null };
	const store = createStore(() => ({ room })) as unknown as RoomStore;
	return (ready: boolean, loading: boolean) => (
		<RoomStoreContext.Provider value={store}>
			<RoomScreenContext.Provider value={{ ready, loading, lastSeen: null, clearLastSeen: jest.fn() }}>
				<ListContainer
					rid='room'
					t='c'
					listRef={{ current: null }}
					onLongPress={jest.fn()}
					hideSystemMessages={[]}
					showMessageInMainThread
					serverVersion={null}
				/>
			</RoomScreenContext.Provider>
		</RoomStoreContext.Provider>
	);
};

it('waits for the first database result before showing the empty room', () => {
	mockRows = [];
	mockHasObservedWindow = false;
	const renderRoom = createRoom();
	const { rerender } = render(renderRoom(false, false));
	expect(screen.queryByTestId('room-view-empty')).toBeNull();
	mockHasObservedWindow = true;
	rerender(renderRoom(false, false));
	expect(screen.getByTestId('room-view-empty')).toBeOnTheScreen();
});

it('keeps the list mounted when a new team has no messages', () => {
	mockRows = [];
	const renderRoom = createRoom();
	const { rerender } = render(renderRoom(true, false));
	const list = screen.getByTestId('room-view-messages');
	expect(list).toBeVisible();
	mockRows = [latest];
	rerender(renderRoom(true, false));
	expect(screen.getByTestId('room-view-messages')).toBe(list);
	expect(screen.getByText('latest')).toBeVisible();
});

it('shows the cached message on first open and keeps it when older history arrives', () => {
	mockRows = [latest];
	const renderRoom = createRoom();
	const { rerender } = render(renderRoom(false, false));
	expect(screen.getByText('latest')).toBeVisible();
	rerender(renderRoom(true, true));
	expect(screen.getByText('latest')).toBeVisible();
	mockRows = [latest, { id: 'older' }];
	rerender(renderRoom(true, false));
	expect(screen.getByText('older')).toBeVisible();
	expect(screen.getByText('latest')).toBeVisible();
});
