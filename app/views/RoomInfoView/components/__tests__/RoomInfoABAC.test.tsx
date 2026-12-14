import { render, screen } from '@testing-library/react-native';

import { RoomInfoABAC } from '../RoomInfoABAC';

test('shows each Room attribute label and all its values', () => {
	render(
		<RoomInfoABAC
			abacAttributes={[
				{ key: 'Chat sensitivity', values: ['Classified', 'Top Secret'] },
				{ key: 'Department', values: ['Engineering', 'Design'] }
			]}
		/>
	);

	expect(screen.getByText('Chat sensitivity')).toBeVisible();
	expect(screen.getByText('Classified')).toBeVisible();
	expect(screen.getByText('Top Secret')).toBeVisible();
	expect(screen.getByText('Department')).toBeVisible();
	expect(screen.getByText('Engineering')).toBeVisible();
	expect(screen.getByText('Design')).toBeVisible();
});
