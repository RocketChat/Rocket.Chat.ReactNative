import { useCallback, useEffect, useReducer, useRef } from 'react';
import { type FlatList } from 'react-native';
import { type SearchBarCommands } from 'react-native-screens';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { searchLocal, searchRemote } from '~/lib/methods/search';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import { announceSearchResultsForAccessibility } from '~/lib/methods/helpers/announceSearchResultsForAccessibility';

interface SearchState {
	searchEnabled: boolean;
	searching: boolean;
	searchResults: IRoomItem[] | undefined;
}

type SearchAction =
	| { type: 'START_SEARCH' }
	| { type: 'SEARCH_LOCAL'; payload: IRoomItem[] }
	| { type: 'SEARCH_SUCCESS'; payload: IRoomItem[] }
	| { type: 'SEARCH_FAILURE' }
	| { type: 'STOP_SEARCH' }
	| { type: 'SET_SEARCHING'; payload: boolean };

const initialState: SearchState = {
	searchEnabled: false,
	searching: false,
	searchResults: undefined
};

const searchReducer = (state: SearchState, action: SearchAction): SearchState => {
	switch (action.type) {
		case 'START_SEARCH':
			return {
				...state,
				searchEnabled: true
			};
		case 'SEARCH_LOCAL':
			// Paint local results immediately while the backend request is still in flight
			return {
				...state,
				searchResults: action.payload
			};
		case 'SEARCH_SUCCESS':
			return {
				...state,
				searching: false,
				searchResults: action.payload
			};
		case 'STOP_SEARCH':
			return initialState;
		case 'SEARCH_FAILURE':
			return {
				...state,
				searching: false,
				searchResults: state.searchResults ?? []
			};
		case 'SET_SEARCHING':
			return {
				...state,
				searching: action.payload
			};
		default:
			return state;
	}
};

export const useSearch = () => {
	const [state, dispatch] = useReducer(searchReducer, initialState);
	const searchId = useRef(0);
	const searchBarRef = useRef<SearchBarCommands>(null);
	const listRef = useRef<FlatList<IRoomItem>>(null);

	const runSearch = useCallback(async (text: string) => {
		searchId.current += 1;
		const currentSearchId = searchId.current;
		const isStale = () => currentSearchId !== searchId.current;
		const hasQuery = text.trim().length > 0;

		dispatch({ type: 'SET_SEARCHING', payload: hasQuery });

		try {
			const localData = await searchLocal({ text });
			if (isStale()) return;
			dispatch({ type: 'SEARCH_LOCAL', payload: localData as IRoomItem[] });

			const result = await searchRemote({ text, localData });
			if (isStale()) return;
			dispatch({ type: 'SEARCH_SUCCESS', payload: result as IRoomItem[] });
			announceSearchResultsForAccessibility(result.length);
		} catch (e) {
			if (isStale()) return;
			dispatch({ type: 'SEARCH_FAILURE' });
		}
	}, []);

	const search = useDebounce((text: string) => {
		if (!state.searchEnabled) return;
		runSearch(text);
	}, 500);

	const startSearch = useCallback(() => {
		listRef.current?.scrollToOffset({ offset: 0, animated: false });
		dispatch({ type: 'START_SEARCH' });
		search.cancel();
		runSearch('');
	}, [search, runSearch]);

	const resetSearch = useCallback(() => {
		searchId.current += 1;
		search.cancel();
		dispatch({ type: 'STOP_SEARCH' });
	}, [search]);

	const stopSearch = useCallback(() => {
		searchBarRef.current?.cancelSearch();
		resetSearch();
	}, [resetSearch]);

	const server = useAppSelector(state => state.server.server);
	useEffect(() => stopSearch, [server, stopSearch]);

	return {
		searching: state.searching,
		searchEnabled: state.searchEnabled,
		searchResults: state.searchResults,
		startSearch,
		stopSearch,
		resetSearch,
		search,
		searchBarRef,
		listRef
	};
};
