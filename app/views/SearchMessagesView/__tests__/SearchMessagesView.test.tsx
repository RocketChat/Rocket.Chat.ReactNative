import { ActivityIndicator, FlatList } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { type ComponentProps } from 'react';
import { Provider } from 'react-redux';

import SearchMessagesView from '..';
import { selectServerSuccess } from '~/actions/server';
import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import database from '~/lib/database';
import { initStore } from '~/lib/store/auxStore';
import { mockedStore } from '~/reducers/mockedStore';

interface ISearchRequest {
	params: { roomId: string; searchText: string; count: number; offset: number };
	succeed: (messages: object[]) => Promise<void>;
	fail: () => Promise<void>;
}

const mockSearchRequests: ISearchRequest[] = [];

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		get: (_endpoint: string, params: ISearchRequest['params']) =>
			new Promise((resolve, reject) => {
				const { act: settle } = jest.requireActual('@testing-library/react-native');
				mockSearchRequests.push({
					params,
					succeed: messages => settle(async () => resolve({ success: true, messages })),
					fail: () => settle(async () => reject(new Error('Search failed')))
				});
			})
	}
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	...jest.requireActual('~/lib/methods/helpers/log'),
	__esModule: true,
	default: jest.fn()
}));

const PAGE_SIZE = 50;
const NO_RESULTS = 'No results found';

const createMessage = (msg: string) => ({
	_id: msg,
	rid: 'general',
	msg,
	ts: '2027-01-01T10:00:00.000Z',
	u: { _id: 'user-id', username: 'rocket.cat', name: 'Rocket Cat' },
	attachments: [],
	urls: []
});

const createPage = (label: string) => Array.from({ length: PAGE_SIZE }, (_, index) => createMessage(`${label} ${index}`));

const renderView = (encrypted = false) => {
	const props = {
		navigation: { navigate: jest.fn() },
		route: { params: { rid: 'general', t: 'c', encrypted } }
	} as unknown as ComponentProps<typeof SearchMessagesView>;
	return render(
		<Provider store={mockedStore}>
			<SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
				<SearchMessagesView navigation={props.navigation} route={props.route} theme='light' />
			</SafeAreaInsetsContext.Provider>
		</Provider>
	);
};

const typeSearch = (searchText: string) => fireEvent.changeText(screen.getByTestId('search-message-view-input'), searchText);

const passDebounce = () => act(() => jest.advanceTimersByTimeAsync(textInputDebounceTime));

const search = async (searchText: string) => {
	typeSearch(searchText);
	await passDebounce();
};

const reachEnd = (visibleMessage: string) => {
	fireEvent(screen.getByText(visibleMessage), 'endReached');
};

const listedMessages = () => screen.UNSAFE_getByType(FlatList).props.data.map(({ msg }: { msg: string }) => msg);

const isLoading = () => screen.UNSAFE_queryAllByType(ActivityIndicator).length > 0;

describe('SearchMessagesView', () => {
	beforeAll(() => {
		initStore(mockedStore);
		mockedStore.dispatch(selectServerSuccess({ server: 'https://example.com', version: '8.0.0', name: 'Example' }));
	});

	beforeEach(() => {
		jest.useFakeTimers();
		mockSearchRequests.length = 0;
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it('asks for the first page and shows its match when typing resumes while a request is in flight', async () => {
		renderView();
		await search('rel');
		typeSearch('release');
		await mockSearchRequests[0].succeed([createMessage('relative')]);
		await passDebounce();

		expect(mockSearchRequests[1].params).toMatchObject({ searchText: 'release', offset: 0 });

		await mockSearchRequests[1].succeed([createMessage('release notes')]);
		expect(screen.getByText('release notes')).toBeTruthy();
		expect(screen.queryByText('relative')).toBeNull();
	});

	it('keeps the results of the newer search when an older answer arrives last', async () => {
		renderView();
		await search('re');
		await search('release');
		await mockSearchRequests[1].succeed([createMessage('release notes')]);
		await mockSearchRequests[0].succeed([createMessage('quarterly report')]);

		expect(screen.getByText('release notes')).toBeTruthy();
		expect(screen.queryByText('quarterly report')).toBeNull();
	});

	it('keeps loading the newer search when an older one fails', async () => {
		renderView();
		await search('re');
		await search('release');
		await mockSearchRequests[0].fail();

		expect(isLoading()).toBe(true);
		expect(screen.queryByText(NO_RESULTS)).toBeNull();

		await mockSearchRequests[1].succeed([createMessage('release notes')]);
		expect(screen.getByText('release notes')).toBeTruthy();
		expect(isLoading()).toBe(false);
	});

	it('shows the empty state when the current search has no matches', async () => {
		renderView();
		await search('nothing');
		expect(screen.queryByText(NO_RESULTS)).toBeNull();

		await mockSearchRequests[0].succeed([]);
		expect(screen.getByText(NO_RESULTS)).toBeTruthy();
	});

	it('stops loading when the current search fails', async () => {
		renderView();
		await search('release');
		await mockSearchRequests[0].fail();

		expect(isLoading()).toBe(false);
	});

	it('appends the second page when the end of the list is reached', async () => {
		renderView();
		await search('release');
		const firstPage = createPage('release');
		await mockSearchRequests[0].succeed(firstPage);
		reachEnd('release 0');

		expect(mockSearchRequests[1].params).toMatchObject({ searchText: 'release', offset: PAGE_SIZE });

		await mockSearchRequests[1].succeed([createMessage('older release')]);
		expect(listedMessages()).toEqual([...firstPage.map(({ msg }) => msg), 'older release']);
	});

	it('drops a second page that arrives after a new search started', async () => {
		renderView();
		await search('release');
		await mockSearchRequests[0].succeed(createPage('release'));
		reachEnd('release 0');
		typeSearch('report');
		await mockSearchRequests[1].succeed([createMessage('older release')]);

		expect(isLoading()).toBe(true);
		expect(screen.queryByText('older release')).toBeNull();

		await passDebounce();
		expect(mockSearchRequests[2].params).toMatchObject({ searchText: 'report', offset: 0 });

		await mockSearchRequests[2].succeed([createMessage('quarterly report')]);
		expect(screen.getByText('quarterly report')).toBeTruthy();
	});

	it('searches an encrypted room in the local database without a request', async () => {
		const fetch = jest.fn(() => Promise.resolve([createMessage('secret release')]));
		jest.mocked(database.active.get).mockReturnValue({ query: () => ({ fetch }) } as never);
		renderView(true);
		await search('release');

		expect(screen.getByText('secret release')).toBeTruthy();
		expect(mockSearchRequests).toHaveLength(0);
	});
});
