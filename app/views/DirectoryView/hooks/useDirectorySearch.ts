import { useEffect, useRef, useState } from 'react';

import { type IServerRoom } from '~/definitions/IRoom';
import { announceSearchResultsForAccessibility } from '~/lib/methods/helpers/announceSearchResultsForAccessibility';
import { useDebounce } from '~/lib/methods/helpers/debounce';
import log, { events, logEvent } from '~/lib/methods/helpers/log';
import { getDirectory } from '~/lib/services/restApi';

type DirectoryResults = { rooms: IServerRoom[]; fetchedCount: number; total: number };

const emptyResults: DirectoryResults = { rooms: [], fetchedCount: 0, total: -1 };

const newRoomsInPage = (page: IServerRoom[], ids: Set<string>) =>
	page.filter(room => {
		if (ids.has(room._id)) {
			return false;
		}
		ids.add(room._id);
		return true;
	});

const hasMore = (results: DirectoryResults) => results.fetchedCount < results.total;

export const useDirectorySearch = (directoryDefaultView: string) => {
	const [results, setResults] = useState(emptyResults);
	const [loading, setLoading] = useState(true);
	const [text, setText] = useState('');
	const [globalUsers, setGlobalUsers] = useState(true);
	const [type, setType] = useState(directoryDefaultView);
	const searchRoomIds = useRef(new Set<string>());
	const newSearchPending = useRef(false);

	// useDebounce keeps a ref to the latest callback, so this always reads fresh state
	const load = useDebounce(async () => {
		const newSearch = newSearchPending.current;
		newSearchPending.current = false;
		if (!newSearch && (loading || !hasMore(results))) {
			return;
		}

		const roomIds = searchRoomIds.current;
		const isStale = () => roomIds !== searchRoomIds.current;
		setLoading(true);

		try {
			const directories = await getDirectory({
				text,
				type,
				workspace: globalUsers ? 'all' : 'local',
				offset: newSearch ? 0 : results.fetchedCount,
				count: 50,
				sort: type === 'users' ? { username: 1 } : { usersCount: -1 }
			});
			if (isStale()) {
				return;
			}
			if (directories.success) {
				const page = directories.result as IServerRoom[];
				const newRooms = newRoomsInPage(page, roomIds);
				setResults(previous => {
					const current = newSearch ? emptyResults : previous;
					return {
						rooms: newRooms.length > 0 ? current.rooms.concat(newRooms) : current.rooms,
						fetchedCount: current.fetchedCount + page.length,
						total: directories.total
					};
				});
				setLoading(false);
				// Announce the full total on a fresh search; loadMore pages shouldn't re-announce
				if (newSearch) {
					announceSearchResultsForAccessibility(directories.total);
				}
			} else {
				setLoading(false);
			}
		} catch (e) {
			log(e);
			if (!isStale()) {
				setLoading(false);
			}
		}
	}, 200);

	const startSearch = () => {
		searchRoomIds.current = new Set<string>();
		newSearchPending.current = true;
		load();
	};
	const search = () => {
		setResults(emptyResults);
		setLoading(true);
		startSearch();
	};
	const loadMore = () => load();

	const onSearchChangeText = (newText: string) => {
		setText(newText);
		search();
	};

	const changeType = (newType: string) => {
		setType(newType);

		if (newType === 'users') {
			logEvent(events.DIRECTORY_SEARCH_USERS);
		} else if (newType === 'channels') {
			logEvent(events.DIRECTORY_SEARCH_CHANNELS);
		} else if (newType === 'teams') {
			logEvent(events.DIRECTORY_SEARCH_TEAMS);
		}

		search();
	};

	const toggleWorkspace = () => {
		setGlobalUsers(prev => !prev);
		search();
	};

	useEffect(() => {
		startSearch();
	}, []);

	return {
		data: results.rooms,
		loading,
		type,
		globalUsers,
		search,
		loadMore,
		onSearchChangeText,
		changeType,
		toggleWorkspace
	};
};
