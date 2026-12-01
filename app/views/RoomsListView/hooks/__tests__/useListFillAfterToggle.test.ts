import { act, renderHook } from '@testing-library/react-native';

import { IDLE_LIST_FILL, TOGGLE_LIST_FILL, useListFillAfterToggle } from '../useListFillAfterToggle';
import { TOGGLE_SETTLE_MS } from '../useSectionToggleAnimation';

describe('useListFillAfterToggle', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	const renderFill = () =>
		renderHook(({ collapsedGroups }: { collapsedGroups: ReadonlySet<string> }) => useListFillAfterToggle(collapsedGroups), {
			initialProps: { collapsedGroups: new Set<string>() }
		});

	it('fills the list in regular batches before any section toggles', () => {
		const { result } = renderFill();

		expect(result.current.listFill).toBe(IDLE_LIST_FILL);
	});

	it('holds the list fill back while a section toggle animates', () => {
		const { result, rerender } = renderFill();

		rerender({ collapsedGroups: new Set(['Channels']) });

		expect(result.current).toEqual({ isSettling: true, listFill: TOGGLE_LIST_FILL });
	});

	it('resumes regular batches once the toggle settles', () => {
		const { result, rerender } = renderFill();

		rerender({ collapsedGroups: new Set(['Channels']) });
		act(() => jest.advanceTimersByTime(TOGGLE_SETTLE_MS));

		expect(result.current).toEqual({ isSettling: false, listFill: IDLE_LIST_FILL });
	});

	it('restarts the hold when another toggle lands before the first settles', () => {
		const { result, rerender } = renderFill();

		rerender({ collapsedGroups: new Set(['Channels']) });
		act(() => jest.advanceTimersByTime(TOGGLE_SETTLE_MS - 100));
		rerender({ collapsedGroups: new Set(['Channels', 'Teams']) });
		act(() => jest.advanceTimersByTime(TOGGLE_SETTLE_MS - 100));

		expect(result.current.listFill).toBe(TOGGLE_LIST_FILL);
	});
});
