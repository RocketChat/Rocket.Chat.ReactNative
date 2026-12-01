import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { createToggleSettle } from '../../utils/createToggleSettle';
import DeferredMount from '../DeferredMount';

const SETTLE_MS = 500;
const CONTENT_WINDOW = { top: 0, bottom: 1000 };

const renderRow = (settle: ReturnType<typeof createToggleSettle>, offset: number) => (
	<DeferredMount settle={settle} offset={offset} height={76}>
		<Text>room</Text>
	</DeferredMount>
);

describe('DeferredMount', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('renders the row right away when it mounts inside the toggle window', () => {
		const settle = createToggleSettle({ settleMs: SETTLE_MS, rowsPerFrame: 1 });
		settle.start(CONTENT_WINDOW);

		render(renderRow(settle, 500));

		expect(screen.getByText('room')).toBeTruthy();
	});

	it('holds a row that mounts outside the toggle window until its release', () => {
		const settle = createToggleSettle({ settleMs: SETTLE_MS, rowsPerFrame: 1 });
		settle.start(CONTENT_WINDOW);

		render(renderRow(settle, 5000));
		expect(screen.queryByText('room')).toBeNull();

		act(() => jest.advanceTimersByTime(SETTLE_MS));
		expect(screen.getByText('room')).toBeTruthy();
	});

	it('keeps a released row rendered through later toggles', () => {
		const settle = createToggleSettle({ settleMs: SETTLE_MS, rowsPerFrame: 1 });
		settle.start(CONTENT_WINDOW);
		const { rerender } = render(renderRow(settle, 5000));
		act(() => jest.advanceTimersByTime(SETTLE_MS));

		act(() => settle.start(CONTENT_WINDOW));
		rerender(renderRow(settle, 6000));

		expect(screen.getByText('room')).toBeTruthy();
	});
});
