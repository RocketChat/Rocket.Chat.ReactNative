import { render, screen } from '@testing-library/react-native';

import ThemeConversationPreview from '../ThemeConversationPreview';
import { colors } from '~/lib/constants/colors';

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
