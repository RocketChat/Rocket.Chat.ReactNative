import { act, render } from '@testing-library/react-native';
import { FlatList } from 'react-native';

import MessagesView from '../index';
import { Encryption } from '~/lib/encryption';
import { getMessages, getPinnedMessages } from '~/lib/services/restApi';

jest.mock('react-redux', () => ({
	...jest.requireActual('react-redux'),
	connect: () => (Component: any) => (props: any) => {
		const { createElement } = require('react');
		return createElement(Component, {
			user: { id: 'uid', username: 'me', token: 'tok' },
			...props
		});
	}
}));

jest.mock('react-native-safe-area-context', () => ({
	...jest.requireActual('react-native-safe-area-context'),
	withSafeAreaInsets: (Component: any) => (props: any) => {
		const { createElement } = require('react');
		return createElement(Component, {
			insets: { top: 0, left: 0, right: 0, bottom: 0 },
			...props
		});
	}
}));

jest.mock('~/containers/message/stores/MessageRoomStore', () => ({
	MessageRoomProvider: ({ children }: { children: any }) => children
}));
jest.mock('~/containers/message/stores/A11yGate', () => ({
	A11yGateProvider: ({ children }: { children: any }) => children
}));

jest.mock(
	'~/containers/SafeAreaView',
	() =>
		({ children }: { children: any }) =>
			children
);

jest.mock('~/lib/services/restApi', () => ({
	getFiles: jest.fn(),
	getMessages: jest.fn(),
	getPinnedMessages: jest.fn(),
	togglePinMessage: jest.fn(),
	toggleStarMessage: jest.fn()
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: {
		decryptMessages: jest.fn(),
		decryptFiles: jest.fn()
	}
}));

jest.mock('~/containers/message', () => {
	const { Text: RNText } = require('react-native');
	const { createElement } = require('react');
	return (props: any) => {
		const { item } = props;
		const encrypted = item.t === 'e2e' && item.e2e !== 'done';
		return createElement(
			RNText,
			{ testID: encrypted ? 'message-encrypted' : `message-${item._id}` },
			encrypted ? 'Encrypted_message' : item.msg
		);
	};
});

const mockedDecryptMessages = Encryption.decryptMessages as jest.Mock;
const mockedGetPinned = getPinnedMessages as jest.Mock;
const mockedGetMessages = getMessages as jest.Mock;

const enc = (id: string) => ({ _id: id, rid: 'rid', t: 'e2e', e2e: 'pending', msg: `CIPHER-${id}`, ts: '2024-01-01' });

const renderView = (name: string) =>
	render(
		<MessagesView
			{...({
				navigation: { setOptions: jest.fn(), navigate: jest.fn() },
				route: { params: { rid: 'rid', t: 'c', name } }
			} as any)}
		/>
	);

describe('MessagesView encrypted messages', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockedDecryptMessages.mockImplementation(async (msgs: any[]) =>
			msgs.map(m => (m.t === 'e2e' ? { ...m, msg: `clear-${m._id}`, e2e: 'done' } : m))
		);
	});

	it.each([
		['Pinned', mockedGetPinned],
		['Starred', mockedGetMessages],
		['Mentions', mockedGetMessages]
	])('%s decrypts REST messages before rendering them', async (name, fetchMock) => {
		fetchMock.mockResolvedValue({ success: true, messages: [enc('m1')], total: 1 });
		const { findByText, queryByTestId } = renderView(name);

		expect(await findByText('clear-m1')).toBeTruthy();
		expect(queryByTestId('message-encrypted')).toBeNull();
		expect(mockedDecryptMessages).toHaveBeenCalledTimes(1);
		expect(mockedDecryptMessages.mock.calls[0][0]).toEqual([expect.objectContaining({ _id: 'm1', msg: 'CIPHER-m1' })]);
	});

	it.each([
		['Pinned', mockedGetPinned],
		['Starred', mockedGetMessages],
		['Mentions', mockedGetMessages]
	])('%s decrypts the second page, fetched at offset 50, and stops at the total', async (name, fetchMock) => {
		const page1 = Array.from({ length: 50 }, (_, i) => enc(`p1-${i}`));
		fetchMock
			.mockResolvedValueOnce({ success: true, messages: page1, total: 51 })
			.mockResolvedValueOnce({ success: true, messages: [enc('p2-0')], total: 51 });

		const view = renderView(name);
		await view.findByText('clear-p1-0');
		const list = () => view.UNSAFE_getByType(FlatList);

		await act(async () => {
			await list().props.onEndReached();
		});

		expect(list().props.data).toHaveLength(51);
		expect(list().props.data[50]).toEqual(expect.objectContaining({ _id: 'p2-0', msg: 'clear-p2-0', e2e: 'done' }));
		expect(fetchMock.mock.calls[1][0]).toEqual(expect.objectContaining({ offset: 50 }));

		await act(async () => {
			await list().props.onEndReached();
		});
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
