import { useState } from 'react';

import openSourceLibraries from './openSourceLibraries.json';

export type TOpenSourceLibrary = (typeof openSourceLibraries)[number];

const filterOpenSourceLibraries = (searchText: string): TOpenSourceLibrary[] => {
	const normalizedSearch = searchText.trim().toLowerCase();
	if (!normalizedSearch) {
		return openSourceLibraries;
	}
	return openSourceLibraries.filter(
		({ name, license }) => name.toLowerCase().includes(normalizedSearch) || license.toLowerCase().includes(normalizedSearch)
	);
};

export const useOpenSourceLibraries = () => {
	const [searchText, setSearchText] = useState('');
	return { libraries: filterOpenSourceLibraries(searchText), setSearchText };
};
