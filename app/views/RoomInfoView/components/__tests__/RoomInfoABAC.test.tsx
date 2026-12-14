import { render, screen } from '@testing-library/react-native';

import { RoomInfoABAC } from '../RoomInfoABAC';

test('shows every value of a Room attribute with multiple values', () => {
	render(<RoomInfoABAC abacAttributes={[{ key: 'Chat sensitivity', values: ['Classified', 'Top Secret'] }]} />);

	expect(screen.getByText('Classified')).toBeVisible();
	expect(screen.getByText('Top Secret')).toBeVisible();
});
