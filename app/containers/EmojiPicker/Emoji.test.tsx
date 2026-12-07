import { render, screen } from '@testing-library/react-native';

import { Emoji } from './Emoji';

const customEmojis = { clap: { name: 'clap', extension: 'png' } };

jest.mock('../../lib/hooks/useAppSelector', () => ({
	useAppSelector: (selector: (state: any) => any) =>
		selector({ customEmojis, server: { server: 'https://open.rocket.chat' }, login: { user: {} } })
}));

describe('Emoji', () => {
	it('renders the unicode emoji when there is no custom emoji with that name', () => {
		render(<Emoji emoji='thumbsup' />);

		expect(screen.getByText('👍️')).toBeOnTheScreen();
	});
});
