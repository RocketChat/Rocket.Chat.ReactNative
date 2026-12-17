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
			user: { id: 'uid' },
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
	getMessages: jest.fn(),
	getPinnedMessages: jest.fn()
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: {
		decryptMessages: jest.fn()
	}
}));

jest.mock('~/containers/message', () => {
	const { Text: RNText } = require('react-native');
	const { createElement } = require('react');
	return ({ item }: any) => createElement(RNText, null, item.msg);
});

const mockedDecryptMessages = Encryption.decryptMessages as jest.Mock;
const mockedGetPinned = getPinnedMessages as jest.Mock;
const mockedGetMessages = getMessages as jest.Mock;

const encryptedMessage = (id: string) => ({ _id: id, t: 'e2e', msg: `CIPHER-${id}` });

const renderView = (name: string) =>
	render(<MessagesView navigation={{ setOptions: jest.fn() } as any} route={{ params: { rid: 'rid', t: 'c', name } } as any} />);

describe('MessagesView encrypted messages', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockedDecryptMessages.mockImplementation((msgs: any[]) =>
			Promise.resolve(msgs.map(m => (m.t === 'e2e' ? { ...m, msg: `clear-${m._id}`, e2e: 'done' } : m)))
		);
	});

	it.each([
		['Pinned', mockedGetPinned],
		['Starred', mockedGetMessages],
		['Mentions', mockedGetMessages]
	])('%s decrypts each page, fetches the second at offset 50, and stops at the total', async (name, fetchMock) => {
		const page1 = Array.from({ length: 50 }, (_, i) => encryptedMessage(`p1-${i}`));
		fetchMock
			.mockResolvedValueOnce({ success: true, messages: page1, total: 51 })
			.mockResolvedValueOnce({ success: true, messages: [encryptedMessage('p2-0')], total: 51 });

		const view = renderView(name);
		await view.findByText('clear-p1-0');
		expect(mockedDecryptMessages).toHaveBeenCalledTimes(1);
		expect(mockedDecryptMessages.mock.calls[0][0][0]).toEqual(expect.objectContaining({ _id: 'p1-0', msg: 'CIPHER-p1-0' }));
		const list = () => view.UNSAFE_getByType(FlatList);

		await act(async () => {
			await list().props.onEndReached();
		});

		expect(mockedDecryptMessages).toHaveBeenCalledTimes(2);
		expect(list().props.data).toHaveLength(51);
		expect(list().props.data[50]).toEqual(expect.objectContaining({ _id: 'p2-0', msg: 'clear-p2-0', e2e: 'done' }));
		expect(fetchMock.mock.calls[1][0]).toEqual(expect.objectContaining({ offset: 50 }));

		await act(async () => {
			await list().props.onEndReached();
		});
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('renders unencrypted messages unchanged next to decrypted ones, in order', async () => {
		mockedGetPinned.mockResolvedValueOnce({
			success: true,
			messages: [{ _id: 'plain-0', msg: 'hello' }, encryptedMessage('e-1'), { _id: 'plain-2', t: 'uj', msg: 'joined' }],
			total: 3
		});

		const view = renderView('Pinned');
		await view.findByText('clear-e-1');
		const data = view.UNSAFE_getByType(FlatList).props.data;
		expect(data.map((m: { msg: string }) => m.msg)).toEqual(['hello', 'clear-e-1', 'joined']);
		expect(view.getByText('hello')).toBeTruthy();
	});
});
