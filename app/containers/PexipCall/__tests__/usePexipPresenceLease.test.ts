import { AppState, type AppStateStatus } from 'react-native';
import { renderHook } from '@testing-library/react-native';

import { videoConferenceHeartbeat } from '~/lib/services/restApi';
import { usePexipPresenceLease } from '../usePexipPresenceLease';

jest.mock('~/lib/services/restApi', () => ({ videoConferenceHeartbeat: jest.fn() }));

const heartbeat = jest.mocked(videoConferenceHeartbeat);
const remove = jest.fn();
let changeListener: ((state: AppStateStatus) => void) | undefined;

const flush = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

const deferred = () => {
	let resolve: () => void = () => {};
	const promise = new Promise<void>(r => (resolve = r));
	return { promise, resolve };
};

describe('usePexipPresenceLease', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		changeListener = undefined;
		heartbeat.mockResolvedValue(undefined as never);
		jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
			changeListener = listener as (state: AppStateStatus) => void;
			return { remove };
		});
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	it('does nothing without a call', () => {
		renderHook(() => usePexipPresenceLease(undefined, true));
		jest.advanceTimersByTime(120_000);
		expect(heartbeat).not.toHaveBeenCalled();
		expect(AppState.addEventListener).not.toHaveBeenCalled();
	});

	it('does nothing while inactive', () => {
		renderHook(() => usePexipPresenceLease('call-1', false));
		jest.advanceTimersByTime(120_000);
		expect(heartbeat).not.toHaveBeenCalled();
		expect(AppState.addEventListener).not.toHaveBeenCalled();
	});

	it('renews on mount', () => {
		renderHook(() => usePexipPresenceLease('call-1', true));
		expect(heartbeat).toHaveBeenCalledTimes(1);
		expect(heartbeat).toHaveBeenCalledWith('call-1');
	});

	it('renews every 30 seconds', async () => {
		renderHook(() => usePexipPresenceLease('call-1', true));
		await flush();

		jest.advanceTimersByTime(29_999);
		expect(heartbeat).toHaveBeenCalledTimes(1);

		jest.advanceTimersByTime(1);
		expect(heartbeat).toHaveBeenCalledTimes(2);
		await flush();

		jest.advanceTimersByTime(30_000);
		expect(heartbeat).toHaveBeenCalledTimes(3);
		expect(heartbeat).toHaveBeenLastCalledWith('call-1');
	});

	it('keeps renewing after a failed renewal', async () => {
		heartbeat.mockRejectedValueOnce(new Error('500'));
		renderHook(() => usePexipPresenceLease('call-1', true));
		await flush();

		jest.advanceTimersByTime(30_000);

		expect(heartbeat).toHaveBeenCalledTimes(2);
	});

	it('skips a renewal while the previous one is in flight', async () => {
		const pending = deferred();
		heartbeat.mockReturnValueOnce(pending.promise as never);
		renderHook(() => usePexipPresenceLease('call-1', true));

		jest.advanceTimersByTime(30_000);
		expect(heartbeat).toHaveBeenCalledTimes(1);

		pending.resolve();
		await flush();
		jest.advanceTimersByTime(30_000);
		expect(heartbeat).toHaveBeenCalledTimes(2);
	});

	it('renews when the app comes to the foreground', async () => {
		renderHook(() => usePexipPresenceLease('call-1', true));
		await flush();
		jest.advanceTimersByTime(20_000);

		changeListener?.('background');
		expect(heartbeat).toHaveBeenCalledTimes(1);

		changeListener?.('active');
		expect(heartbeat).toHaveBeenCalledTimes(2);
	});

	it('throttles a foreground renewal right after a renewal', async () => {
		renderHook(() => usePexipPresenceLease('call-1', true));
		await flush();
		jest.advanceTimersByTime(14_999);

		changeListener?.('active');

		expect(heartbeat).toHaveBeenCalledTimes(1);
	});

	it('stops renewing on unmount', async () => {
		const clearIntervalSpy = jest.spyOn(global, 'clearInterval');
		const { unmount } = renderHook(() => usePexipPresenceLease('call-1', true));
		await flush();

		unmount();
		jest.advanceTimersByTime(120_000);

		expect(heartbeat).toHaveBeenCalledTimes(1);
		expect(clearIntervalSpy).toHaveBeenCalled();
		expect(remove).toHaveBeenCalledTimes(1);
	});

	it('stops renewing when persistent chat is turned off', () => {
		const { rerender } = renderHook(({ active }: { active: boolean }) => usePexipPresenceLease('call-1', active), {
			initialProps: { active: true }
		});
		heartbeat.mockClear();

		rerender({ active: false });
		jest.advanceTimersByTime(60_000);

		expect(heartbeat).not.toHaveBeenCalled();
		expect(remove).toHaveBeenCalled();
	});

	it('renews the new call at once when the call changes', async () => {
		const { rerender } = renderHook(({ callId }: { callId: string }) => usePexipPresenceLease(callId, true), {
			initialProps: { callId: 'call-1' }
		});
		await flush();

		rerender({ callId: 'call-2' });

		expect(heartbeat).toHaveBeenCalledTimes(2);
		expect(heartbeat).toHaveBeenLastCalledWith('call-2');
		expect(remove).toHaveBeenCalledTimes(1);
	});
});
