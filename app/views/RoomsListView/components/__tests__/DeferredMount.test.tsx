import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import DeferredMount from '../DeferredMount';

const renderRow = (props: { defersOnMount: boolean; isSettling: boolean }) => (
	<DeferredMount height={76} {...props}>
		<Text>room</Text>
	</DeferredMount>
);

describe('DeferredMount', () => {
	it('renders the row right away when it mounts on screen', () => {
		render(renderRow({ defersOnMount: false, isSettling: true }));

		expect(screen.getByText('room')).toBeTruthy();
	});

	it('holds a row that mounts off screen until the toggle settles', () => {
		const { rerender } = render(renderRow({ defersOnMount: true, isSettling: true }));

		expect(screen.queryByText('room')).toBeNull();

		rerender(renderRow({ defersOnMount: true, isSettling: false }));

		expect(screen.getByText('room')).toBeTruthy();
	});

	it('keeps a mounted row rendered when a later toggle finds it off screen', () => {
		const { rerender } = render(renderRow({ defersOnMount: false, isSettling: false }));

		rerender(renderRow({ defersOnMount: true, isSettling: true }));

		expect(screen.getByText('room')).toBeTruthy();
	});
});
