import { act } from 'react';
import { fireEvent } from '@testing-library/react-native';

import MessageContainer from '../index';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { createMessageActionStore, MessageActionStoreContext } from '../stores/MessageActionStore';
import { renderWithMessageProviders } from './testHelpers';
import { type MessageRoomState } from '../stores/MessageRoomStore';

jest.mock('../components/Touchable/Touch', () => {
	const { forwardRef } = require('react');
	const { TouchableOpacity } = require('react-native');
	return forwardRef(({ children, onPress, onLongPress, ...props }: any, ref: any) => (
		<TouchableOpacity ref={ref} onPress={onPress} onLongPress={onLongPress} {...props}>
			{children}
		</TouchableOpacity>
	));
});

const createMockMessage = (overrides: Record<string, any> = {}): TAnyMessageModel =>
	({
		id: 'msg-1',
		msg: 'Hello World',
		t: undefined,
		ts: new Date(),
		u: { _id: 'user-1', username: 'testuser', name: 'Test User' },
		alias: undefined,
		groupable: true,
		avatar: undefined,
		emoji: undefined,
		attachments: undefined,
		urls: undefined,
		status: undefined,
		pinned: undefined,
		editedBy: undefined,
		reactions: undefined,
		role: undefined,
		drid: undefined,
		dcount: undefined,
		dlm: undefined,
		tmid: undefined,
		tcount: undefined,
		tlm: undefined,
		replies: undefined,
		mentions: undefined,
		channels: undefined,
		unread: undefined,
		autoTranslate: undefined,
		translations: undefined,
		tmsg: undefined,
		blocks: undefined,
		e2e: undefined,
		md: undefined,
		comment: undefined,
		experimentalSubscribe: jest.fn(() => jest.fn()),
		...overrides
	}) as unknown as TAnyMessageModel;

const baseProps = {
	rid: 'room-1'
};

const room: Partial<MessageRoomState> = { rid: baseProps.rid };

const renderContainer = (itemOverrides: Record<string, any> = {}, propOverrides: Record<string, any> = {}) => {
	const props = { ...baseProps, ...propOverrides };
	return renderWithMessageProviders(<MessageContainer item={createMockMessage(itemOverrides)} {...props} />, {
		room
	});
};

it('renders a normal message without crashing', () => {
	const { getByTestId } = renderContainer();
	expect(getByTestId('message-msg-1')).toBeTruthy();
});

it('renders the message text', () => {
	const { getByText } = renderContainer({ msg: 'Hello World' });
	expect(getByText('Hello World')).toBeTruthy();
});

it('reveals an ignored message when tapped', () => {
	const { getByTestId, queryByTestId } = renderContainer({ msg: 'Hello World' }, { isIgnored: true });
	expect(getByTestId('message-ignored-Hello World')).toBeTruthy();
	fireEvent.press(getByTestId('message-ignored-Hello World'));
	expect(queryByTestId('message-ignored-Hello World')).toBeNull();
});

it('fires the onLongPress callback when long-pressed', () => {
	const onLongPress = jest.fn();
	const { getByTestId } = renderContainer({}, { onLongPress });
	fireEvent(getByTestId('message-msg-1'), 'longPress');
	expect(onLongPress).toHaveBeenCalledTimes(1);
});

describe('edit highlight reacts to MessageActionStore', () => {
	it('shows editing testID when the store marks this message as being edited', () => {
		const store = createMessageActionStore({ kind: 'edit', messageId: 'msg-1' });
		const item = createMockMessage({ id: 'msg-1' });
		const { getByTestId } = renderWithMessageProviders(
			<MessageActionStoreContext.Provider value={store}>
				<MessageContainer item={item} {...baseProps} />
			</MessageActionStoreContext.Provider>,
			{ room }
		);
		expect(getByTestId('message-editing-msg-1')).toBeTruthy();
	});

	it('removes editing testID when the store clears', async () => {
		const store = createMessageActionStore({ kind: 'edit', messageId: 'msg-1' });
		const item = createMockMessage({ id: 'msg-1' });
		const { queryByTestId } = renderWithMessageProviders(
			<MessageActionStoreContext.Provider value={store}>
				<MessageContainer item={item} {...baseProps} />
			</MessageActionStoreContext.Provider>,
			{ room }
		);
		await act(() => {
			store.getState().actions.clear();
		});
		expect(queryByTestId('message-editing-msg-1')).toBeNull();
	});
});

it('updates indicators when the same message is pinned, edited and unpinned', () => {
	let notify: () => void;
	const message = createMockMessage({
		experimentalSubscribe: (listener: () => void) => {
			notify = listener;
			return jest.fn();
		}
	});
	const { queryByTestId } = renderWithMessageProviders(<MessageContainer item={message} />, { room });
	const update = (fields: Partial<TAnyMessageModel>) =>
		act(() => {
			Object.assign(message, fields);
			notify();
		});
	expect(queryByTestId('Hello World-pinned')).toBeNull();
	update({ pinned: true });
	expect(queryByTestId('Hello World-pinned')).toBeTruthy();
	update({ pinned: false, editedBy: { _id: 'user-1', username: 'testuser' } });
	expect(queryByTestId('Hello World-pinned')).toBeNull();
	expect(queryByTestId('Hello World-edited')).toBeTruthy();
	update({ editedBy: undefined });
	expect(queryByTestId('Hello World-edited')).toBeNull();
});

it('switches from plain text to rich content when a message gains a reaction or a thread', () => {
	let notify: () => void;
	const message = createMockMessage({
		md: [{ type: 'PARAGRAPH', value: [{ type: 'PLAIN_TEXT', value: 'Hello World' }] }],
		experimentalSubscribe: (listener: () => void) => {
			notify = listener;
			return jest.fn();
		}
	});
	const { getByText, getByTestId, queryByTestId } = renderWithMessageProviders(<MessageContainer item={message} />, { room });
	expect(getByText('Hello World')).toBeTruthy();
	expect(queryByTestId('message-add-reaction')).toBeNull();
	act(() => {
		Object.assign(message, { reactions: [{ emoji: ':smile:', usernames: ['testuser'] }] });
		notify();
	});
	expect(getByTestId('message-add-reaction')).toBeTruthy();
	act(() => {
		Object.assign(message, { reactions: [], tlm: new Date(), tcount: 1 });
		notify();
	});
	expect(queryByTestId('message-add-reaction')).toBeNull();
	expect(getByTestId('message-thread-button-Hello World')).toBeTruthy();
});
