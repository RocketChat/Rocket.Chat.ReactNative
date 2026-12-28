import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { type IListProps, type TMessageRowProps } from '../../definitions';
import ListContainer from '..';

const message = (minute: number) => ({ id: String(minute), ts: new Date(2026, 0, 1, 16, minute) });
const lastRead = message(3);
const firstUnread = message(35);
const latest = message(36);
let mockRows = [latest, lastRead, message(2)];

jest.mock('~/containers/MessageComposer/hooks/useComposerCoveredHeight', () => ({ useComposerCoveredHeight: () => 0 }));
jest.mock('../hooks/useMessages', () => ({
	useMessages: () => [mockRows, jest.fn(), { highTs: null, loadOlderMessages: jest.fn(), windowKey: 0, hasObservedWindow: true }]
}));
jest.mock('../components/EmptyRoom', () => () => null);
jest.mock('../../components/MessageRow', () => ({
	MessageRow: ({ item, previousItem }: TMessageRowProps) => {
		const { Text } = require('react-native');
		const { getMessageSeparators } = require('~/containers/message/utils');
		const { showUnreadSeparator } = getMessageSeparators(previousItem, item, new Date(2026, 0, 1, 16, 30));
		return (
			<Text>
				{showUnreadSeparator ? 'unread ' : ''}
				{item.id}
			</Text>
		);
	}
}));
jest.mock('../components/List', () => {
	const { LegendList } = require('@legendapp/list/react-native');
	return ({ data, renderItem, extraData }: IListProps) => (
		<LegendList
			testID='messages'
			data={data}
			renderItem={renderItem}
			extraData={extraData}
			keyExtractor={(row: { id: string }) => row.id}
			estimatedItemSize={80}
			recycleItems={false}
		/>
	);
});

afterEach(() => {
	jest.useRealTimers();
});

it('moves the only unread separator when history fills a gap without moving the latest row', () => {
	jest.useFakeTimers();
	const room = () => (
		<ListContainer
			rid='room'
			t='c'
			listRef={{ current: null }}
			onLongPress={jest.fn()}
			hideSystemMessages={[]}
			showMessageInMainThread
			serverVersion={null}
		/>
	);
	const { rerender } = render(room());
	fireEvent(screen.getByTestId('messages'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 600 } } });
	act(() => jest.runOnlyPendingTimers());
	expect(screen.getByText('unread 36')).toBeOnTheScreen();
	mockRows = [latest, firstUnread, lastRead];
	rerender(room());
	act(() => jest.runOnlyPendingTimers());
	expect(screen.getByText('unread 35')).toBeOnTheScreen();
	expect(screen.getAllByText(/^unread /)).toHaveLength(1);
	expect(screen.getByText('36')).toBeOnTheScreen();
});
