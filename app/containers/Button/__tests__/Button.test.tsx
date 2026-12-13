import { render, screen } from '@testing-library/react-native';

import Button from '..';
import { colors } from '~/lib/constants/colors';
import { ThemeContext } from '~/theme';

it('pairs the Ocean dark accent with dark lettering and preserves custom label colors', () => {
	render(
		<ThemeContext.Provider value={{ theme: 'ocean-dark', colors: colors['ocean-dark'] }}>
			<Button title='Save' onPress={jest.fn()} />
			<Button title='Delete' backgroundColor='#AA0000' color='#FFFFFF' onPress={jest.fn()} />
		</ThemeContext.Provider>
	);

	expect(screen.getByText('Save')).toHaveStyle({ color: '#241523' });
	expect(screen.getByText('Delete')).toHaveStyle({ color: '#FFFFFF' });
});
