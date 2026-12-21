import { act, renderHook } from '@testing-library/react-native';

import { isExternalKeyboardConnected, subscribeExternalKeyboard } from '../../methods/helpers/externalInput';
import { useIsExternalKeyboardConnected } from '../useIsExternalKeyboardConnected';

jest.mock('../../methods/helpers/externalInput', () => ({
	isExternalKeyboardConnected: jest.fn(() => false),
	subscribeExternalKeyboard: jest.fn(() => () => {})
}));

const emitKeyboardChange = (connected: boolean) => {
	const listener = jest.mocked(subscribeExternalKeyboard).mock.calls.at(-1)?.[0];
	jest.mocked(isExternalKeyboardConnected).mockReturnValue(connected);
	act(() => listener?.(connected));
};

describe('useIsExternalKeyboardConnected', () => {
	beforeEach(() => {
		jest.mocked(isExternalKeyboardConnected).mockReturnValue(false);
	});

	it('starts from the connected state the device reports', () => {
		jest.mocked(isExternalKeyboardConnected).mockReturnValue(true);
		const { result } = renderHook(() => useIsExternalKeyboardConnected());
		expect(result.current).toBe(true);
	});

	it('turns on when a keyboard connects and off when it disconnects', () => {
		const { result } = renderHook(() => useIsExternalKeyboardConnected());
		expect(result.current).toBe(false);

		emitKeyboardChange(true);
		expect(result.current).toBe(true);

		emitKeyboardChange(false);
		expect(result.current).toBe(false);
	});

	it('picks up a keyboard that connected before it started listening', () => {
		jest.mocked(subscribeExternalKeyboard).mockImplementationOnce(() => {
			jest.mocked(isExternalKeyboardConnected).mockReturnValue(true);
			return () => {};
		});
		const { result } = renderHook(() => useIsExternalKeyboardConnected());
		expect(result.current).toBe(true);
	});

	it('stops listening on unmount', () => {
		const unsubscribe = jest.fn();
		jest.mocked(subscribeExternalKeyboard).mockReturnValueOnce(unsubscribe);
		const { unmount } = renderHook(() => useIsExternalKeyboardConnected());
		unmount();
		expect(unsubscribe).toHaveBeenCalled();
	});
});
