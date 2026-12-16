import openSourceLibraries from './openSourceLibraries.json';

export type TOpenSourceLibrary = (typeof openSourceLibraries)[number];

const filterOpenSourceLibraries = (libraries: TOpenSourceLibrary[], searchText: string): TOpenSourceLibrary[] => {
	const normalizedSearch = searchText.trim().toLowerCase();
	if (!normalizedSearch) {
		return libraries;
	}
	return libraries.filter(
		({ name, license }) => name.toLowerCase().includes(normalizedSearch) || license.toLowerCase().includes(normalizedSearch)
	);
};

export const useOpenSourceLibraries = (searchText: string): TOpenSourceLibrary[] =>
	filterOpenSourceLibraries(openSourceLibraries, searchText);
