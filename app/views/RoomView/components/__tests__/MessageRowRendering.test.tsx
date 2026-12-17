import { render } from '@testing-library/react-native';
import { createStore } from 'zustand';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type RoomStore } from '~/views/RoomView/definitions';
import { LastSeenContext, RoomScreenContext } from '~/views/RoomView/stores/RoomScreenContext';
import { RoomStoreContext } from '~/views/RoomView/stores/RoomStoreContext';
import { MessageRow } from '../MessageRow';

const mockMessage = jest.fn();
jest.mock('~/containers/message', () => ({ __esModule: true, default: (props: unknown) => mockMessage(props) }));
jest.mock('../../LoadMore', () => () => null);

it('skips loading updates but refreshes the unread divider when lastSeen changes', () => {
	const store = createStore(() => ({ room: { rid: 'room', t: 'c' } })) as unknown as RoomStore;
	const previousItem = { id: 'previous' } as TAnyMessageModel;
	const item = { id: 'current' } as TAnyMessageModel;
	const onLongPress = jest.fn();
	const renderRow = (loading: boolean, lastSeen: Date | null) => (
		<RoomStoreContext.Provider value={store}>
			<RoomScreenContext.Provider value={{ ready: !loading, loading, lastSeen, clearLastSeen: jest.fn() }}>
				<LastSeenContext.Provider value={lastSeen}>
					<MessageRow item={item} previousItem={previousItem} onLongPress={onLongPress} />
				</LastSeenContext.Provider>
			</RoomScreenContext.Provider>
		</RoomStoreContext.Provider>
	);
	const { rerender } = render(renderRow(true, null));
	expect(mockMessage).toHaveBeenCalledWith(expect.objectContaining({ lastSeen: null }));
	mockMessage.mockClear();
	rerender(renderRow(false, null));
	expect(mockMessage).not.toHaveBeenCalled();
	const lastSeen = new Date();
	rerender(renderRow(false, lastSeen));
	expect(mockMessage).toHaveBeenCalledWith(expect.objectContaining({ lastSeen }));
});
