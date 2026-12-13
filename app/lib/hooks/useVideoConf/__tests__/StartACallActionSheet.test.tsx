import { render, screen } from '@testing-library/react-native';
import { getContrast } from 'color2k';
import { StyleSheet } from 'react-native';

import StartACallActionSheet from '../StartACallActionSheet';
import { colors } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';

jest.mock('react-redux', () => ({ useDispatch: () => jest.fn() }));
jest.mock('../../useAppSelector', () => ({
	useAppSelector: (selector: (state: unknown) => unknown) =>
		selector({ login: { user: { username: 'alice' } }, videoConf: { calling: true } })
}));
jest.mock('../../useUserData', () => () => ({ direct: true }));
jest.mock('~/containers/Avatar', () => () => null);
jest.mock('~/containers/CallHeader', () => ({ CallHeader: () => null }));
jest.mock('~/containers/Ringer', () => () => null);
jest.mock('expo-camera', () => ({}));

it('keeps Cancel readable while an outgoing call rings', () => {
	render(
		<ThemeContext.Provider value={{ theme: 'grove-dark', colors: colors['grove-dark'] }}>
			<StartACallActionSheet rid='room' />
		</ThemeContext.Provider>
	);
	const label = StyleSheet.flatten(screen.getByText('Cancel').props.style);
	const button = StyleSheet.flatten(screen.getByRole('button').props.style);
	expect(getContrast(label.color, button.backgroundColor)).toBeGreaterThanOrEqual(4.5);
});
