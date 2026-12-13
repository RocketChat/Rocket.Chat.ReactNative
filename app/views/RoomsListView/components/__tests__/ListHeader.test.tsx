import { render, screen } from '@testing-library/react-native';

import ListHeader from '../ListHeader';
import * as List from '~/containers/List';
import { colors } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';

jest.mock('~/lib/hooks/useAppSelector', () => ({ useAppSelector: () => 'REQUEST_PASSWORD' }));
jest.mock('~/ee/omnichannel/containers/OmnichannelHeader', () => () => null);
jest.mock('~/lib/hooks/useMasterDetail', () => ({ useMasterDetail: () => false }));

it('keeps the encryption prompt readable in T3 Chat dark', () => {
	render(
		<ThemeContext.Provider value={{ theme: 't3-chat-dark', colors: colors['t3-chat-dark'] }}>
			<ListHeader />
		</ThemeContext.Provider>
	);

	expect(screen.getByText('Enter E2EE password')).toHaveStyle({ color: '#FBD0E8' });
	expect(screen.UNSAFE_getByType(List.Icon).props.color).toBe('#FBD0E8');
	expect(screen.UNSAFE_getByProps({ testID: 'listheader-encryption', underlayColor: '#A3004C' }).props.backgroundColor).toBe(
		'#A3004C'
	);
});
