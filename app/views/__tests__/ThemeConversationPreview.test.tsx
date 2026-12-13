import { render, screen } from '@testing-library/react-native';
import { getContrast } from 'color2k';
import { StyleSheet } from 'react-native';

import ThemeConversationPreview from '../ThemeConversationPreview';
import { colors, darkThemes, lightThemes } from '~/lib/constants/colors';

test('updates the room, unread badge and conversation when the preview palette changes', () => {
	const { rerender } = render(<ThemeConversationPreview theme='ocean-dark' />);
	expect(screen.getByText('general')).toHaveStyle({ color: colors['ocean-dark'].fontTitlesLabels });
	expect(screen.getByText('10:32', { exact: true })).toBeOnTheScreen();
	expect(screen.getByTestId('unread-badge-2')).toBeOnTheScreen();
	expect(screen.getByText('Coffee break? ☕')).toHaveStyle({ color: colors['ocean-dark'].fontDefault });
	expect(screen.getByText('See you in five!')).toHaveStyle({ color: colors['ocean-dark'].fontDefault });
	rerender(<ThemeConversationPreview theme='iris-light' />);
	expect(screen.getByText('general')).toHaveStyle({ color: colors['iris-light'].fontTitlesLabels });
	expect(screen.getByText('Coffee break? ☕')).toHaveStyle({ color: colors['iris-light'].fontDefault });
	expect(screen.getByText('10:32')).toHaveStyle({ color: colors['iris-light'].fontSecondaryInfo });
});

test.each([...lightThemes, ...darkThemes])('keeps message initials readable in $id', ({ id }) => {
	render(<ThemeConversationPreview theme={id} />);
	const alex = StyleSheet.flatten(screen.getByText('A').props.style);
	const mia = StyleSheet.flatten(screen.getByText('M').props.style);
	expect(getContrast(alex.color, colors[id].surfaceSelected)).toBeGreaterThanOrEqual(4.5);
	expect(getContrast(mia.color, colors[id].buttonBackgroundPrimaryDefault)).toBeGreaterThanOrEqual(4.5);
});
