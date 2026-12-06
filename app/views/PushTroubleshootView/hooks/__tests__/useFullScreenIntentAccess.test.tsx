import { act, renderHook } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { Provider } from 'react-redux';

import { APP_STATE } from '~/actions/actionsTypes';
import { createMockedStore } from '~/reducers/mockedStore';
import { useFullScreenIntentAccess } from '../useFullScreenIntentAccess';

const mockCanUseFullScreenIntent = jest.fn();

jest.mock('~/lib/native/NativeVoip', () => ({
	__esModule: true,
	default: {
		canUseFullScreenIntent: () => mockCanUseFullScreenIntent()
	}
}));

const renderAccess = (store = createMockedStore()) => {
	const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
	const { result } = renderHook(() => useFullScreenIntentAccess(), { wrapper: Wrapper });
	return { store, result };
};

const background = (store: ReturnType<typeof createMockedStore>) =>
	act(() => {
		store.dispatch({ type: APP_STATE.BACKGROUND });
	});
const foreground = (store: ReturnType<typeof createMockedStore>) =>
	act(() => {
		store.dispatch({ type: APP_STATE.FOREGROUND });
	});

describe('useFullScreenIntentAccess', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockCanUseFullScreenIntent.mockReturnValue(true);
	});

	it.each([true, false])('returns the access read on mount (%s)', access => {
		mockCanUseFullScreenIntent.mockReturnValue(access);
		const { result } = renderAccess();
		expect(result.current).toBe(access);
	});

	it('re-reads access when the app returns to the foreground after it was granted', () => {
		mockCanUseFullScreenIntent.mockReturnValue(false);
		const { store, result } = renderAccess();

		background(store);
		mockCanUseFullScreenIntent.mockReturnValue(true);
		foreground(store);

		expect(result.current).toBe(true);
	});

	it('re-reads access when the app returns to the foreground after it was revoked', () => {
		const { store, result } = renderAccess();

		background(store);
		mockCanUseFullScreenIntent.mockReturnValue(false);
		foreground(store);

		expect(result.current).toBe(false);
	});

	it('follows the latest read across several round trips', () => {
		const { store, result } = renderAccess();

		[false, true, false, false, true].forEach(access => {
			background(store);
			mockCanUseFullScreenIntent.mockReturnValue(access);
			foreground(store);
			expect(result.current).toBe(access);
		});
	});

	it('does not re-read when foreground is dispatched while already in the foreground', () => {
		const { store, result } = renderAccess();

		mockCanUseFullScreenIntent.mockReturnValue(false);
		foreground(store);

		expect(result.current).toBe(true);
	});

	it('reads a fresh value when the app starts in the background and then comes to the foreground', () => {
		const store = createMockedStore();
		background(store);
		mockCanUseFullScreenIntent.mockReturnValue(false);
		const { result } = renderAccess(store);
		expect(result.current).toBe(false);

		mockCanUseFullScreenIntent.mockReturnValue(true);
		foreground(store);

		expect(result.current).toBe(true);
	});
});
