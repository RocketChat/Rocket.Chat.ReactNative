import { createContext, createRef, memo, type ReactElement, type RefObject } from 'react';
import { type FlatList } from 'react-native';
import { type SearchBarCommands } from 'react-native-screens';

import { type IRoomItem } from '~/containers/RoomItem/interfaces';
import { useSearch } from '../hooks/useSearch';

export const RoomsSearchContext = createContext<{
	searching: boolean;
	searchEnabled: boolean;
	searchResults: IRoomItem[] | undefined;
	startSearch: () => void;
	stopSearch: () => void;
	resetSearch: () => void;
	search: (text: string) => void;
	searchBarRef: RefObject<SearchBarCommands | null>;
	listRef: RefObject<FlatList<IRoomItem> | null>;
}>({
	searching: false,
	searchEnabled: false,
	searchResults: undefined,
	startSearch: () => {},
	stopSearch: () => {},
	resetSearch: () => {},
	search: () => {},
	searchBarRef: createRef<SearchBarCommands>(),
	listRef: createRef<FlatList<IRoomItem>>()
});

interface RoomsSearchProviderProps {
	children: ReactElement;
}

const RoomsSearchProvider = ({ children }: RoomsSearchProviderProps) => {
	const searchContext = useSearch();

	return <RoomsSearchContext.Provider value={searchContext}>{children}</RoomsSearchContext.Provider>;
};

export default memo(RoomsSearchProvider);
