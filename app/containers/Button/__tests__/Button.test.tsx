import { ActivityIndicator, StyleSheet } from 'react-native';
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

it.each([
	{ type: 'primary' as const },
	{ type: 'secondary' as const },
	{ type: 'primary' as const, backgroundColor: '#AA0000', color: '#241523' }
])('keeps the loading indicator visible against the disabled $type surface', props => {
	render(
		<ThemeContext.Provider value={{ theme: 'iris-dark', colors: colors['iris-dark'] }}>
			<Button
				type={props.type}
				color={props.color}
				backgroundColor={props.backgroundColor}
				testID='save'
				loading
				title='Save'
				onPress={jest.fn()}
			/>
		</ThemeContext.Provider>
	);

	expect(screen.UNSAFE_getByType(ActivityIndicator).props.color).toBe('#FFFAFF');
	expect(StyleSheet.flatten(screen.getByTestId('save').props.style).opacity ?? 1).toBe(1);
});
