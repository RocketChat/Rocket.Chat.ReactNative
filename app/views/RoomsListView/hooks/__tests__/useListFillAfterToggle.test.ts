import { act, renderHook } from '@testing-library/react-native';

import { IDLE_LIST_FILL, TOGGLE_LIST_FILL, useListFillAfterToggle } from '../useListFillAfterToggle';
import { TOGGLE_SETTLE_MS } from '../useSectionToggleAnimation';

const CONTENT_WINDOW = { top: 0, bottom: 1000 };

describe('useListFillAfterToggle', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('fills the list in regular batches before any section toggles', () => {
		const { result } = renderHook(() => useListFillAfterToggle());

		expect(result.current.listFill).toBe(IDLE_LIST_FILL);
	});

	it('holds the list fill back while a section toggle animates', () => {
		const { result } = renderHook(() => useListFillAfterToggle());

		act(() => result.current.settle.start(CONTENT_WINDOW));

		expect(result.current.listFill).toBe(TOGGLE_LIST_FILL);
	});

	it('resumes regular batches once the toggle settles', () => {
		const { result } = renderHook(() => useListFillAfterToggle());

		act(() => result.current.settle.start(CONTENT_WINDOW));
		act(() => jest.advanceTimersByTime(TOGGLE_SETTLE_MS));

		expect(result.current.listFill).toBe(IDLE_LIST_FILL);
	});

	it('restarts the hold when another toggle lands before the first settles', () => {
		const { result } = renderHook(() => useListFillAfterToggle());

		act(() => result.current.settle.start(CONTENT_WINDOW));
		act(() => jest.advanceTimersByTime(TOGGLE_SETTLE_MS - 100));
		act(() => result.current.settle.start(CONTENT_WINDOW));
		act(() => jest.advanceTimersByTime(TOGGLE_SETTLE_MS - 100));

		expect(result.current.listFill).toBe(TOGGLE_LIST_FILL);
	});

	it('keeps the same settle store across renders', () => {
		const { result, rerender } = renderHook(() => useListFillAfterToggle());
		const { settle } = result.current;

		rerender({});

		expect(result.current.settle).toBe(settle);
	});
});
