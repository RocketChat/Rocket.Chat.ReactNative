import { act, fireEvent, render } from '@testing-library/react-native';
import { type ReactElement, type ReactNode } from 'react';
import { FlatList } from 'react-native';
import { type NativeStackNavigationOptions } from '@react-navigation/native-stack';

import DiscussionsView from '..';
import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import { type IMessageFromServer } from '~/definitions/IMessage';
import { getDiscussions } from '~/lib/services/restApi';

let latestHeaderOptions: NativeStackNavigationOptions = {};

jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useRoute: () => ({ params: { rid: 'rid-1', t: 'c' } }),
	useNavigation: () => ({
		setOptions: jest.fn((options: NativeStackNavigationOptions) => {
			latestHeaderOptions = options;
		})
	})
}));

jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasNativeHeaderBar: { get: () => false, configurable: true } }
	)
);

jest.mock('~/lib/services/restApi', () => ({
	getDiscussions: jest.fn()
}));

jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: jest.fn((selector: (state: any) => any) => selector({ server: { server: 'https://open.rocket.chat' } }))
}));

jest.mock('~/lib/hooks/useMasterDetail', () => ({
	useMasterDetail: () => false
}));

jest.mock('~/lib/methods/helpers/goRoom', () => ({
	goRoom: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/theme', () => ({
	useTheme: () => ({ colors: { surfaceRoom: '#ffffff', surfaceTint: '#f0f0f0' } })
}));

jest.mock('~/containers/SafeAreaView', () => ({ children }: { children: ReactNode }) => children);
jest.mock('~/containers/List', () => ({ Separator: () => null }));
jest.mock('~/containers/ActivityIndicator', () => () => null);
jest.mock('~/containers/CustomIcon', () => ({ CustomIcon: () => null }));
jest.mock('~/containers/Radio', () => () => null);
jest.mock('~/containers/Header', () => () => null);
jest.mock('~/containers/ActionSheet/Provider', () => ({
	showActionSheetRef: jest.fn()
}));

jest.mock('~/containers/Header/components/HeaderButton', () => {
	const { Pressable } = require('react-native');
	const { createElement } = require('react');
	return {
		Container: ({ children }: { children: ReactNode }) => children,
		Item: ({ testID, iconName, onPress }: { testID?: string; iconName?: string; onPress?: () => void }) =>
			createElement(Pressable, { testID: testID ?? `header-button-${iconName}`, onPress }),
		Drawer: () => null,
		BadgeWarn: () => null,
		BadgeCount: () => null
	};
});

jest.mock('~/containers/SearchHeader', () => {
	const { TextInput } = require('react-native');
	const { createElement } = require('react');
	return ({ onSearchChangeText, testID }: { onSearchChangeText?: (text: string) => void; testID?: string }) =>
		createElement(TextInput, { testID, onChangeText: onSearchChangeText });
});

jest.mock('~/containers/BackgroundContainer', () => {
	const { Text } = require('react-native');
	const { createElement } = require('react');
	return ({ text, loading }: { text?: string; loading?: boolean }) =>
		createElement(Text, { testID: 'background-container' }, loading ? 'loading' : text);
});

jest.mock('../Item', () => {
	const { Text } = require('react-native');
	const { createElement } = require('react');
	return ({ item }: { item: IMessageFromServer }) => createElement(Text, { testID: `discussion-item-${item._id}` }, item.msg);
});

const mockGetDiscussions = getDiscussions as jest.Mock;

const makeDiscussion = (id: string, msg = `Discussion ${id}`): IMessageFromServer => ({
	_id: id,
	rid: 'rid-1',
	drid: `drid-${id}`,
	msg,
	ts: '2026-12-30T00:00:00.000Z',
	u: { _id: 'u1', username: 'user1' },
	_updatedAt: '2026-12-30T00:00:00.000Z',
	dml: '2026-12-30T00:00:00.000Z',
	t: 'discussion-created'
});

const pageResponse = (messages: IMessageFromServer[], total: number) => ({
	success: true,
	messages,
	count: messages.length,
	total
});

const createDeferred = <T,>() => {
	let resolve: (value: T) => void = () => {};
	const promise = new Promise<T>(r => {
		resolve = r;
	});
	return { promise, resolve };
};

const flushPromises = async () => {
	await act(async () => {
		await Promise.resolve();
		await Promise.resolve();
	});
};

const openSearch = () => {
	const headerRight = latestHeaderOptions.headerRight?.({} as never) as ReactElement;
	const header = render(headerRight);
	fireEvent.press(header.getByTestId('discussion-messages-view-search'));
	header.unmount();
};

const typeSearchWithoutWaiting = (text: string) => {
	const headerTitle = latestHeaderOptions.headerTitle as () => ReactElement;
	const header = render(headerTitle());
	fireEvent.changeText(header.getByTestId('discussion-messages-view-search-header'), text);
	header.unmount();
};

const typeSearch = async (text: string) => {
	typeSearchWithoutWaiting(text);
	await act(async () => {
		jest.advanceTimersByTime(textInputDebounceTime);
	});
	await flushPromises();
};

const cancelSearch = () => {
	const headerLeft = latestHeaderOptions.headerLeft?.({} as never) as ReactElement;
	const header = render(headerLeft);
	fireEvent.press(header.getByTestId('header-button-close'));
	header.unmount();
};

const itemIds = (view: ReturnType<typeof render>) =>
	view.UNSAFE_getByType(FlatList).props.data.map((item: IMessageFromServer) => item._id);

describe('DiscussionsView pagination and search', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		latestHeaderOptions = {};
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('appends subsequent pages during normal browsing and stops at the total', async () => {
		const page1 = Array.from({ length: 50 }, (_, i) => makeDiscussion(`d-${i}`));
		const page2 = [makeDiscussion('d-50'), makeDiscussion('d-51')];

		mockGetDiscussions.mockResolvedValueOnce(pageResponse(page1, 52)).mockResolvedValueOnce(pageResponse(page2, 52));

		const view = render(<DiscussionsView />);
		await flushPromises();

		expect(mockGetDiscussions).toHaveBeenNthCalledWith(1, { roomId: 'rid-1', offset: 0, count: 50, text: '' });
		expect(itemIds(view)).toHaveLength(50);

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		await flushPromises();

		expect(mockGetDiscussions).toHaveBeenNthCalledWith(2, { roomId: 'rid-1', offset: 50, count: 50, text: '' });
		expect(itemIds(view)).toHaveLength(52);
		expect(itemIds(view)[0]).toBe('d-0');
		expect(itemIds(view)[51]).toBe('d-51');

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		expect(mockGetDiscussions).toHaveBeenCalledTimes(2);
	});

	it('deduplicates overlapping discussions across paginated fetches', async () => {
		mockGetDiscussions
			.mockResolvedValueOnce(pageResponse([makeDiscussion('d-1'), makeDiscussion('d-2')], 3))
			.mockResolvedValueOnce(pageResponse([makeDiscussion('d-2'), makeDiscussion('d-3')], 3));

		const view = render(<DiscussionsView />);
		await flushPromises();

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		await flushPromises();

		expect(itemIds(view)).toEqual(['d-1', 'd-2', 'd-3']);
	});

	it('queues and fetches the next browse page when onEndReached fires during an in-flight browse fetch', async () => {
		const page1 = Array.from({ length: 50 }, (_, i) => makeDiscussion(`d-${i}`));
		const page2 = Array.from({ length: 50 }, (_, i) => makeDiscussion(`d-${i + 50}`));
		const page3 = [makeDiscussion('d-100'), makeDiscussion('d-101')];
		const secondFetch = createDeferred<ReturnType<typeof pageResponse>>();

		mockGetDiscussions
			.mockResolvedValueOnce(pageResponse(page1, 102))
			.mockReturnValueOnce(secondFetch.promise)
			.mockResolvedValueOnce(pageResponse(page3, 102));

		const view = render(<DiscussionsView />);
		await flushPromises();

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		expect(mockGetDiscussions).toHaveBeenCalledTimes(2);

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		expect(mockGetDiscussions).toHaveBeenCalledTimes(2);

		await act(async () => {
			secondFetch.resolve(pageResponse(page2, 102));
			await secondFetch.promise;
		});
		await flushPromises();

		expect(mockGetDiscussions).toHaveBeenNthCalledWith(3, { roomId: 'rid-1', offset: 100, count: 50, text: '' });
		expect(itemIds(view)).toHaveLength(102);
		expect(itemIds(view)[101]).toBe('d-101');
	});

	it('maintains separate search pagination state without breaking normal browsing pagination', async () => {
		mockGetDiscussions
			.mockResolvedValueOnce(pageResponse([makeDiscussion('d-1'), makeDiscussion('d-2')], 5))
			.mockResolvedValueOnce(pageResponse([makeDiscussion('s-1'), makeDiscussion('s-2')], 3))
			.mockResolvedValueOnce(pageResponse([makeDiscussion('s-3')], 3))
			.mockResolvedValueOnce(pageResponse([makeDiscussion('d-3'), makeDiscussion('d-4')], 5));

		const view = render(<DiscussionsView />);
		await flushPromises();

		openSearch();
		await typeSearch('match');
		expect(mockGetDiscussions).toHaveBeenNthCalledWith(2, { roomId: 'rid-1', offset: 0, count: 50, text: 'match' });
		expect(itemIds(view)).toEqual(['s-1', 's-2']);

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		await flushPromises();

		expect(mockGetDiscussions).toHaveBeenNthCalledWith(3, { roomId: 'rid-1', offset: 2, count: 50, text: 'match' });
		expect(itemIds(view)).toEqual(['s-1', 's-2', 's-3']);

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		expect(mockGetDiscussions).toHaveBeenCalledTimes(3);

		cancelSearch();
		expect(itemIds(view)).toEqual(['d-1', 'd-2']);

		await act(async () => {
			view.UNSAFE_getByType(FlatList).props.onEndReached();
		});
		await flushPromises();

		expect(mockGetDiscussions).toHaveBeenNthCalledWith(4, { roomId: 'rid-1', offset: 2, count: 50, text: '' });
		expect(itemIds(view)).toEqual(['d-1', 'd-2', 'd-3', 'd-4']);
	});

	it('cancels a pending debounced search when search is cancelled', async () => {
		mockGetDiscussions.mockResolvedValueOnce(pageResponse([makeDiscussion('d-1')], 1));

		const view = render(<DiscussionsView />);
		await flushPromises();

		openSearch();
		typeSearchWithoutWaiting('pending');
		cancelSearch();

		await act(async () => {
			jest.advanceTimersByTime(textInputDebounceTime);
		});
		await flushPromises();

		expect(mockGetDiscussions).toHaveBeenCalledTimes(1);
		expect(itemIds(view)).toEqual(['d-1']);
	});

	it('does not drop a newer search while an earlier search is in flight and ignores the stale response', async () => {
		const firstSearch = createDeferred<ReturnType<typeof pageResponse>>();
		const secondSearch = createDeferred<ReturnType<typeof pageResponse>>();

		mockGetDiscussions
			.mockResolvedValueOnce(pageResponse([makeDiscussion('d-1')], 1))
			.mockReturnValueOnce(firstSearch.promise)
			.mockReturnValueOnce(secondSearch.promise);

		const view = render(<DiscussionsView />);
		await flushPromises();

		openSearch();
		await typeSearch('a');
		expect(mockGetDiscussions).toHaveBeenNthCalledWith(2, { roomId: 'rid-1', offset: 0, count: 50, text: 'a' });

		await typeSearch('ab');
		expect(mockGetDiscussions).toHaveBeenNthCalledWith(3, { roomId: 'rid-1', offset: 0, count: 50, text: 'ab' });

		await act(async () => {
			secondSearch.resolve(pageResponse([makeDiscussion('ab-1')], 1));
			await secondSearch.promise;
		});
		expect(itemIds(view)).toEqual(['ab-1']);

		await act(async () => {
			firstSearch.resolve(pageResponse([makeDiscussion('a-1')], 1));
			await firstSearch.promise;
		});
		expect(itemIds(view)).toEqual(['ab-1']);
	});

	it('ignores an in-flight search response that resolves after search is cancelled', async () => {
		const pendingSearch = createDeferred<ReturnType<typeof pageResponse>>();

		mockGetDiscussions
			.mockResolvedValueOnce(pageResponse([makeDiscussion('d-1')], 1))
			.mockReturnValueOnce(pendingSearch.promise);

		const view = render(<DiscussionsView />);
		await flushPromises();

		openSearch();
		await typeSearch('a');

		cancelSearch();

		await act(async () => {
			pendingSearch.resolve(pageResponse([makeDiscussion('a-1')], 1));
			await pendingSearch.promise;
		});

		expect(itemIds(view)).toEqual(['d-1']);
	});

	it('ignores an in-flight search response after cancelling and reopening search', async () => {
		const staleSearch = createDeferred<ReturnType<typeof pageResponse>>();

		mockGetDiscussions
			.mockResolvedValueOnce(pageResponse([makeDiscussion('d-1')], 1))
			.mockReturnValueOnce(staleSearch.promise);

		const view = render(<DiscussionsView />);
		await flushPromises();

		openSearch();
		await typeSearch('a');
		cancelSearch();
		openSearch();

		await act(async () => {
			staleSearch.resolve(pageResponse([makeDiscussion('a-1')], 1));
			await staleSearch.promise;
		});

		expect(itemIds(view)).toEqual([]);
	});
});
