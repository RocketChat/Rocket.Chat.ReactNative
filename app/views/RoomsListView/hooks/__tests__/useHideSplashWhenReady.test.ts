import { renderHook } from '@testing-library/react-native';
import RNBootSplash from 'react-native-bootsplash';

import { useHideSplashWhenReady } from '../useHideSplashWhenReady';

jest.mock('react-native-bootsplash', () => ({
	__esModule: true,
	default: { hide: jest.fn(() => Promise.resolve()) }
}));

const hide = jest.mocked(RNBootSplash.hide);

describe('useHideSplashWhenReady', () => {
	beforeEach(() => {
		hide.mockClear();
	});

	it('keeps the splash while the rooms list is loading', () => {
		renderHook(() => useHideSplashWhenReady(false));

		expect(hide).not.toHaveBeenCalled();
	});

	it('hides the splash without a fade once the rooms list is ready', () => {
		const { rerender } = renderHook(({ ready }: { ready: boolean }) => useHideSplashWhenReady(ready), {
			initialProps: { ready: false }
		});

		rerender({ ready: true });

		expect(hide).toHaveBeenCalledTimes(1);
		expect(hide).toHaveBeenCalledWith();
	});

	it('hides the splash only once when the list goes back to loading and returns', () => {
		const { rerender } = renderHook(({ ready }: { ready: boolean }) => useHideSplashWhenReady(ready), {
			initialProps: { ready: true }
		});

		rerender({ ready: false });
		rerender({ ready: true });

		expect(hide).toHaveBeenCalledTimes(1);
	});
});
