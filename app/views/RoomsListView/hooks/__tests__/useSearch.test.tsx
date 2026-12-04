import { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { selectServerRequest } from '~/actions/server';
import { createMockedStore } from '~/reducers/mockedStore';
import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { searchLocal, searchRemote } from '~/lib/methods/search';
import { useSearch } from '../useSearch';

jest.mock('~/lib/methods/search', () => ({
	searchLocal: jest.fn(() => Promise.resolve([])),
	searchRemote: jest.fn(() => Promise.resolve([]))
}));

const renderSearch = () => {
	const store = createMockedStore();
	const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
	const { result } = renderHook(() => useSearch(), { wrapper });
	const cancelSearch = jest.fn();
	Object.assign(result.current.searchBarRef, { current: { cancelSearch } });
	return { result, store, cancelSearch };
};

const mockedSearchLocal = jest.mocked(searchLocal);
const mockedSearchRemote = jest.mocked(searchRemote);
const room = { rid: 'GENERAL', name: 'general' } as IRoomItem;
const DEBOUNCE_MS = 500;

const deferred = <T,>() => {
	let resolve: (value: T) => void = () => undefined;
	let reject: (reason: Error) => void = () => undefined;
	const promise = new Promise<T>((promiseResolve, promiseReject) => {
		resolve = promiseResolve;
		reject = promiseReject;
	});
	return { promise, resolve, reject };
};

const flushDebounce = () =>
	act(async () => {
		jest.advanceTimersByTime(DEBOUNCE_MS);
		await Promise.resolve();
	});

describe('RoomsListView useSearch', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockedSearchLocal.mockImplementation(() => Promise.resolve([]));
		mockedSearchRemote.mockImplementation(({ localData = [] }) => Promise.resolve(localData));
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('opens search without a loading state and lists local rooms without waiting for the debounce', async () => {
		mockedSearchLocal.mockImplementation(() => Promise.resolve([room]));
		const { result } = renderSearch();

		act(() => result.current.startSearch());

		expect(result.current.searching).toBe(false);
		expect(result.current.searchResults).toBeUndefined();
		await waitFor(() => expect(result.current.searchResults).toEqual([room]));
		expect(result.current.searching).toBe(false);
		expect(mockedSearchLocal).toHaveBeenCalledWith({ text: '' });
	});

	it('scrolls the list to the top when search opens', async () => {
		const { result } = renderSearch();
		const scrollToOffset = jest.fn();
		Object.assign(result.current.listRef, { current: { scrollToOffset } });

		act(() => result.current.startSearch());

		expect(scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: false });
		await waitFor(() => expect(result.current.searchResults).toEqual([]));
	});

	it('shows the loading state only while a typed query is in flight', async () => {
		const pendingRemote = deferred<IRoomItem[]>();
		mockedSearchRemote.mockImplementation(({ text }) => (text ? pendingRemote.promise : Promise.resolve([room])));
		const { result } = renderSearch();

		act(() => result.current.startSearch());
		act(() => result.current.search('gen'));
		await flushDebounce();
		expect(result.current.searching).toBe(true);

		act(() => result.current.search(''));
		await flushDebounce();
		expect(result.current.searching).toBe(false);
		await waitFor(() => expect(result.current.searchResults).toEqual([room]));
	});

	it('shows no results instead of a blank list when the first search fails', async () => {
		const pendingLocal = deferred<IRoomItem[]>();
		mockedSearchLocal.mockImplementation(() => pendingLocal.promise);
		const { result } = renderSearch();

		act(() => result.current.startSearch());
		await act(async () => {
			pendingLocal.reject(new Error('database unavailable'));
			await pendingLocal.promise.catch(() => undefined);
		});

		expect(result.current.searching).toBe(false);
		expect(result.current.searchResults).toEqual([]);
	});

	it('drops results of a search still in flight when search stops', async () => {
		const pendingLocal = deferred<IRoomItem[]>();
		mockedSearchLocal.mockImplementation(() => pendingLocal.promise);
		const { result } = renderSearch();

		act(() => result.current.startSearch());
		act(() => result.current.resetSearch());
		await act(async () => {
			pendingLocal.resolve([room]);
			await pendingLocal.promise;
		});

		expect(result.current.searchEnabled).toBe(false);
		expect(result.current.searchResults).toBeUndefined();
	});

	it('runs one empty search when search reopens right after the native bar clears its text on cancel', async () => {
		const { result } = renderSearch();

		act(() => result.current.startSearch());
		await waitFor(() => expect(result.current.searchResults).toEqual([]));
		mockedSearchLocal.mockClear();
		act(() => result.current.resetSearch());
		act(() => result.current.search(''));
		act(() => result.current.startSearch());
		await flushDebounce();

		expect(mockedSearchLocal).toHaveBeenCalledTimes(1);
	});

	it('cancels the system search bar and leaves search mode when search stops', () => {
		const { result, cancelSearch } = renderSearch();

		act(() => result.current.startSearch());
		expect(result.current.searchEnabled).toBe(true);

		act(() => result.current.stopSearch());

		expect(cancelSearch).toHaveBeenCalledTimes(1);
		expect(result.current.searchEnabled).toBe(false);
	});

	it('leaves search mode without touching the system search bar on reset', () => {
		const { result, cancelSearch } = renderSearch();

		act(() => result.current.startSearch());
		act(() => result.current.resetSearch());

		expect(cancelSearch).not.toHaveBeenCalled();
		expect(result.current.searchEnabled).toBe(false);
	});

	it('stops searching when the server changes', () => {
		const { result, store, cancelSearch } = renderSearch();

		act(() => result.current.startSearch());
		act(() => {
			store.dispatch(selectServerRequest('https://other.server', '7.0.0'));
		});

		expect(cancelSearch).toHaveBeenCalledTimes(1);
		expect(result.current.searchEnabled).toBe(false);
	});
});
