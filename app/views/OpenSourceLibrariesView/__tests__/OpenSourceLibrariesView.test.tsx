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

describe('OpenSourceLibrariesView', () => {
	it('narrows the list to libraries matching the search', () => {
		render(<OpenSourceLibrariesView />);

		fireEvent.changeText(screen.getByTestId('open-source-libraries-view-search'), 'redux-saga');

		expect(screen.getByTestId('open-source-libraries-view-item-redux-saga')).toBeOnTheScreen();
		expect(screen.queryByTestId('open-source-libraries-view-item-react-redux')).not.toBeOnTheScreen();
		expect(screen.getByText(`${reduxSaga.license} · ${reduxSaga.version}`)).toBeOnTheScreen();
	});

	it('ignores surrounding spaces in the search', () => {
		render(<OpenSourceLibrariesView />);

		fireEvent.changeText(screen.getByTestId('open-source-libraries-view-search'), '  redux-saga  ');

		expect(screen.getByTestId('open-source-libraries-view-item-redux-saga')).toBeOnTheScreen();
	});

	it('matches libraries by license', () => {
		const blueOakLibrary = openSourceLibraries.find(library => library.license === 'BlueOak-1.0.0')!;
		render(<OpenSourceLibrariesView />);

		fireEvent.changeText(screen.getByTestId('open-source-libraries-view-search'), 'blueoak');

		expect(screen.getByTestId(`open-source-libraries-view-item-${blueOakLibrary.name}`)).toBeOnTheScreen();
		expect(screen.queryByTestId('open-source-libraries-view-item-redux-saga')).not.toBeOnTheScreen();
	});

	it('shows an empty state when nothing matches', () => {
		render(<OpenSourceLibrariesView />);

		fireEvent.changeText(screen.getByTestId('open-source-libraries-view-search'), 'no-library-has-this-name');

		expect(screen.getByText('No results found')).toBeOnTheScreen();
	});

	it('opens the library project page on press', () => {
		render(<OpenSourceLibrariesView />);

		fireEvent.changeText(screen.getByTestId('open-source-libraries-view-search'), 'redux-saga');
		fireEvent.press(screen.getByTestId('open-source-libraries-view-item-redux-saga'));

		expect(openLink).toHaveBeenCalledWith(reduxSaga.url, expect.any(String));
	});
});
