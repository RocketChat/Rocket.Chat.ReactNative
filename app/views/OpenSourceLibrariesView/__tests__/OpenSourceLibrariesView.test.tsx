import { fireEvent, render, screen } from '@testing-library/react-native';

import OpenSourceLibrariesView from '..';
import openLink from '~/lib/methods/helpers/openLink';
import openSourceLibraries from '../openSourceLibraries.json';

jest.mock('@react-navigation/native', () => ({
	...jest.requireActual('@react-navigation/native'),
	useNavigation: () => ({ setOptions: jest.fn() })
}));

jest.mock('~/lib/methods/helpers/openLink', () => jest.fn());

const reduxSaga = openSourceLibraries.find(library => library.name === 'redux-saga')!;

const search = (text: string) => fireEvent.changeText(screen.getByPlaceholderText('Search'), text);
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const libraryLink = (name: string) => screen.queryByRole('link', { name: new RegExp(`^${escapeRegExp(name)} `) });

describe('OpenSourceLibrariesView', () => {
	it('narrows the list to libraries matching the search', () => {
		render(<OpenSourceLibrariesView />);

		search('redux-saga');

		expect(libraryLink('redux-saga')).toBeOnTheScreen();
		expect(libraryLink('react-redux')).not.toBeOnTheScreen();
		expect(screen.getByText(`${reduxSaga.license} · ${reduxSaga.version}`)).toBeOnTheScreen();
	});

	it('ignores surrounding spaces in the search', () => {
		render(<OpenSourceLibrariesView />);

		search('  redux-saga  ');

		expect(libraryLink('redux-saga')).toBeOnTheScreen();
	});

	it('matches libraries by license', () => {
		const blueOakLibrary = openSourceLibraries.find(library => library.license === 'BlueOak-1.0.0')!;
		render(<OpenSourceLibrariesView />);

		search('blueoak');

		expect(libraryLink(blueOakLibrary.name)).toBeOnTheScreen();
		expect(libraryLink('redux-saga')).not.toBeOnTheScreen();
	});

	it('shows an empty state when nothing matches', () => {
		render(<OpenSourceLibrariesView />);

		search('no-library-has-this-name');

		expect(screen.getByText('No results found')).toBeOnTheScreen();
	});

	it('opens the library project page on press', () => {
		render(<OpenSourceLibrariesView />);

		search('redux-saga');
		fireEvent.press(libraryLink('redux-saga')!);

		expect(openLink).toHaveBeenCalledWith(reduxSaga.url, expect.any(String));
	});
});
