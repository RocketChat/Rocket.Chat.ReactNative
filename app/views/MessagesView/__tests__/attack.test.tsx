import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { FlatList } from 'react-native';

import MessagesView from '../index';
import { Encryption } from '~/lib/encryption';
import { getFiles, getMessages, getPinnedMessages, togglePinMessage, toggleStarMessage } from '~/lib/services/restApi';

const mockShowActionSheet = jest.fn();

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

jest.mock('~/containers/ActionSheet/Provider', () => ({
	withActionSheet: (Component: any) => (props: any) => {
		const { createElement } = require('react');
		return createElement(Component, { showActionSheet: mockShowActionSheet, ...props });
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
		const { item, onLongPress } = props;
		const encrypted = item.t === 'e2e' && item.e2e !== 'done';
		return createElement(
			RNText,
			{ testID: encrypted ? `message-encrypted-${item._id}` : `message-${item._id}`, onLongPress },
			encrypted ? 'Encrypted_message' : item.msg
		);
	};
});

const mockedDecryptMessages = Encryption.decryptMessages as jest.Mock;
const mockedDecryptFiles = Encryption.decryptFiles as jest.Mock;
const mockedGetPinned = getPinnedMessages as jest.Mock;
const mockedGetMessages = getMessages as jest.Mock;

const enc = (id: string, extra: Record<string, unknown> = {}) => ({
	_id: id,
	rid: 'rid',
	t: 'e2e',
	e2e: 'pending',
	msg: `CIPHER-${id}`,
	ts: '2024-01-01',
	...extra
});
const plain = (id: string, extra: Record<string, unknown> = {}) => ({ _id: id, rid: 'rid', msg: `plain-${id}`, ts: '2024-01-01', ...extra });

const decryptImpl = async (msgs: any[]) =>
	msgs.map(m => (m.t === 'e2e' && m.e2e !== 'done' ? { ...m, msg: `clear-${m._id}`, e2e: 'done' } : m));

const renderView = (name: string) =>
	render(
		<MessagesView
			{...({
				navigation: { setOptions: jest.fn(), navigate: jest.fn() },
				route: { params: { rid: 'rid', t: 'p', name } }
			} as any)}
		/>
	);

const deferred = <T,>() => {
	let resolve!: (v: T) => void;
	const promise = new Promise<T>(r => {
		resolve = r;
	});
	return { promise, resolve };
};

describe('MessagesView decryption attack', () => {
	let consoleErrorSpy: jest.SpyInstance;

	beforeEach(() => {
		jest.clearAllMocks();
		consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
		mockedDecryptMessages.mockImplementation(decryptImpl);
		mockedDecryptFiles.mockImplementation(async (files: any[]) => files);
		(getFiles as jest.Mock).mockResolvedValue({ success: true, files: [], total: 0 });
	});

	afterEach(() => {
		consoleErrorSpy.mockRestore();
	});

	it.each([
		['Pinned', mockedGetPinned],
		['Starred', mockedGetMessages],
		['Mentions', mockedGetMessages]
	])('%s: second page (onEndReached) is decrypted and fetched at offset 50, total kept', async (name, fetchMock) => {
		const page1 = Array.from({ length: 50 }, (_, i) => enc(`p1-${i}`));
		const page2 = [enc('p2-0')];
		fetchMock
			.mockResolvedValueOnce({ success: true, messages: page1, total: 51 })
			.mockResolvedValueOnce({ success: true, messages: page2, total: 51 });

		const view = renderView(name);
		await view.findByText('clear-p1-0');

		await act(async () => {
			await view.UNSAFE_getByType(FlatList).props.onEndReached();
		});

		const rows = () => view.UNSAFE_getByType(FlatList).props.data;
		await waitFor(() => expect(rows()).toHaveLength(51));
		expect(rows()[50]).toEqual(expect.objectContaining({ _id: 'p2-0', msg: 'clear-p2-0', e2e: 'done' }));
		expect(rows().every((m: any) => m.e2e === 'done')).toBe(true);
		expect(mockedDecryptMessages).toHaveBeenCalledTimes(2);
		expect(mockedDecryptMessages.mock.calls[1][0]).toEqual([expect.objectContaining({ _id: 'p2-0', msg: 'CIPHER-p2-0' })]);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[1][0]).toEqual(expect.objectContaining({ offset: 50 }));

		// total reached (51 === 51): another end-reached must not fetch again
		await act(async () => {
			await view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('Pinned: mixed e2e / plain / no-`t` messages keep their order and plain ones are untouched', async () => {
		mockedGetPinned.mockResolvedValue({
			success: true,
			messages: [plain('a'), enc('b'), { _id: 'c', rid: 'rid', msg: 'no type', ts: '2024-01-01' }, enc('d')],
			total: 4
		});
		const view = renderView('Pinned');
		await view.findByText('clear-d');

		const texts = view.UNSAFE_getByType(FlatList).props.data.map((m: any) => m.msg);
		expect(texts).toEqual(['plain-a', 'clear-b', 'no type', 'clear-d']);
	});

	it('Pinned: empty messages array shows the empty state without crashing', async () => {
		mockedGetPinned.mockResolvedValue({ success: true, messages: [], total: 0 });
		const view = renderView('Pinned');

		await waitFor(() => expect(mockedDecryptMessages).toHaveBeenCalledWith([]));
		expect(await view.findByText('No pinned messages')).toBeTruthy();
		expect(consoleErrorSpy).not.toHaveBeenCalled();
	});

	it.each([
		['Pinned', mockedGetPinned],
		['Starred', mockedGetMessages],
		['Mentions', mockedGetMessages]
	])('%s: result.success false is not decrypted and does not crash', async (name, fetchMock) => {
		fetchMock.mockResolvedValue({ success: false, error: 'boom' });
		const view = renderView(name);

		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		await act(async () => {
			await Promise.resolve();
		});
		expect(mockedDecryptMessages).not.toHaveBeenCalled();
		expect(consoleErrorSpy).not.toHaveBeenCalled();
		expect(view.toJSON()).toBeTruthy();
	});

	it('Pinned: decryptMessages rejecting does not crash and stops the spinner', async () => {
		mockedGetPinned.mockResolvedValue({ success: true, messages: [enc('x')], total: 1 });
		mockedDecryptMessages.mockRejectedValue(new Error('decrypt failed'));
		const view = renderView('Pinned');

		await waitFor(() => expect(mockedDecryptMessages).toHaveBeenCalledTimes(1));
		await waitFor(() => expect(view.UNSAFE_queryByType(FlatList)?.props.ListFooterComponent).toBeUndefined());
		expect(view.toJSON()).toBeTruthy();
	});

	it('Pinned: decryptMessages rejecting keeps the existing behaviour (messages still listed as placeholders)', async () => {
		mockedGetPinned.mockResolvedValue({ success: true, messages: [enc('x'), plain('y')], total: 2 });
		mockedDecryptMessages.mockRejectedValue(new Error('decrypt failed'));
		const view = renderView('Pinned');

		await waitFor(() => expect(mockedDecryptMessages).toHaveBeenCalledTimes(1));
		expect(await view.findByText('plain-y')).toBeTruthy();
		expect(view.getByTestId('message-encrypted-x')).toBeTruthy();
	});

	it('Pinned: success with messages undefined does not crash', async () => {
		mockedGetPinned.mockResolvedValue({ success: true, total: 0 });
		mockedDecryptMessages.mockImplementation(async (msgs: any) => (msgs ? decryptImpl(msgs) : msgs));
		const view = renderView('Pinned');

		await waitFor(() => expect(mockedGetPinned).toHaveBeenCalledTimes(1));
		expect(await view.findByText('No pinned messages')).toBeTruthy();
	});

	it('Pinned: unpin from the list uses the decrypted message _id and pinned flag, then removes it', async () => {
		mockedGetPinned.mockResolvedValue({ success: true, messages: [enc('m1', { pinned: true }), plain('m2', { pinned: true })], total: 2 });
		(togglePinMessage as jest.Mock).mockResolvedValue({ success: true });
		const view = renderView('Pinned');

		fireEvent(await view.findByText('clear-m1'), 'longPress');
		expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
		const [option] = mockShowActionSheet.mock.calls[0][0].options;

		await act(async () => {
			await option.onPress();
		});

		expect(togglePinMessage).toHaveBeenCalledWith('m1', true);
		await waitFor(() => expect(view.queryByText('clear-m1')).toBeNull());
		expect(view.getByText('plain-m2')).toBeTruthy();
	});

	it('Starred: unstar from the list uses the decrypted message _id and starred flag', async () => {
		const starred = [{ _id: 'uid' }];
		mockedGetMessages.mockResolvedValue({ success: true, messages: [enc('s1', { starred })], total: 1 });
		(toggleStarMessage as jest.Mock).mockResolvedValue({ success: true });
		const view = renderView('Starred');

		fireEvent(await view.findByText('clear-s1'), 'longPress');
		const [option] = mockShowActionSheet.mock.calls[0][0].options;
		expect(option.icon).toBe('star-filled');

		await act(async () => {
			await option.onPress();
		});

		expect(toggleStarMessage).toHaveBeenCalledWith('s1', starred);
		await waitFor(() => expect(view.queryByText('clear-s1')).toBeNull());
	});

	it('Pinned: repeated onEndReached while a slow decrypt is pending fetches the next page once (no duplicate rows)', async () => {
		const page1 = Array.from({ length: 50 }, (_, i) => plain(`p1-${i}`));
		const page2 = [enc('p2-0')];
		mockedGetPinned
			.mockResolvedValueOnce({ success: true, messages: page1, total: 51 })
			.mockResolvedValue({ success: true, messages: page2, total: 51 });

		const view = renderView('Pinned');
		await view.findByText('plain-p1-0');

		const slow = deferred<any[]>();
		mockedDecryptMessages.mockImplementation(() => slow.promise);

		const list = () => view.UNSAFE_getByType(FlatList);
		await act(async () => {
			list().props.onEndReached();
			await Promise.resolve();
		});
		await act(async () => {
			list().props.onEndReached();
			list().props.onEndReached();
			await Promise.resolve();
		});

		await act(async () => {
			slow.resolve(await decryptImpl(page2));
		});

		await waitFor(() => expect(list().props.data.some((m: any) => m.msg === 'clear-p2-0')).toBe(true));
		expect(mockedGetPinned).toHaveBeenCalledTimes(2);
		const ids = list().props.data.map((m: any) => m._id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).toHaveLength(51);
	});

	it('Pinned: unmounting while decrypt is pending does not throw', async () => {
		mockedGetPinned.mockResolvedValue({ success: true, messages: [enc('u1')], total: 1 });
		const slow = deferred<any[]>();
		mockedDecryptMessages.mockImplementation(() => slow.promise);

		const view = renderView('Pinned');
		await waitFor(() => expect(mockedDecryptMessages).toHaveBeenCalledTimes(1));
		view.unmount();

		await act(async () => {
			slow.resolve(await decryptImpl([enc('u1')]));
		});
		expect(consoleErrorSpy).not.toHaveBeenCalled();
	});

	it('Pinned: decryption keeps urls mapping (url previews still rendered from meta)', async () => {
		mockedGetPinned.mockResolvedValue({
			success: true,
			messages: [enc('l1', { urls: [{ url: 'https://x.y', meta: { pageTitle: 'T', ogDescription: 'D', ogImage: 'I' } }] })],
			total: 1
		});
		const view = renderView('Pinned');
		await view.findByText('clear-l1');

		const [row] = view.UNSAFE_getByType(FlatList).props.data;
		expect(row.urls).toEqual([{ _id: 0, title: 'T', description: 'D', image: 'I', url: 'https://x.y' }]);
	});
});
