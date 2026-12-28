import { act, renderHook } from '@testing-library/react-native';
import { Subject } from 'rxjs';

import { useSubscription } from './useSubscription';
import { observeSubscriptionByRoomId } from '../database/services/Subscription';

jest.mock('../database/services/Subscription', () => ({
	observeSubscriptionByRoomId: jest.fn()
}));

const mockedObserve = jest.mocked(observeSubscriptionByRoomId);

const rooms = new Map<string, Subject<any>>();
const room = (rid: string) => {
	if (!rooms.has(rid)) {
		rooms.set(rid, new Subject());
	}
	return rooms.get(rid) as Subject<any>;
};

const renderSubscription = (rid?: string) =>
	renderHook(({ rid: current }: { rid?: string }) => useSubscription(current), { initialProps: { rid } });

describe('useSubscription', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		rooms.clear();
		mockedObserve.mockImplementation(rid => room(rid));
	});

	it('returns undefined and observes nothing without a rid', () => {
		const { result } = renderSubscription();

		expect(result.current).toBeUndefined();
		expect(mockedObserve).not.toHaveBeenCalled();
	});

	it('returns the subscription of the rid', () => {
		const subscription = { id: 'room-1', encrypted: false };
		const { result } = renderSubscription('room-1');

		act(() => room('room-1').next(subscription));

		expect(result.current).toBe(subscription);
	});

	it('re-renders with the changed fields when the stored subscription updates', () => {
		const subscription = { id: 'room-1', encrypted: false };
		const { result } = renderHook(() => useSubscription('room-1')?.encrypted);
		act(() => room('room-1').next(subscription));
		expect(result.current).toBe(false);

		subscription.encrypted = true;
		act(() => room('room-1').next(subscription));

		expect(result.current).toBe(true);
	});

	it('returns undefined when the room has no subscription', () => {
		const { result } = renderSubscription('room-1');

		act(() => room('room-1').next(null));

		expect(result.current).toBeUndefined();
	});

	it('returns undefined for a new rid until its subscription arrives', () => {
		const second = { id: 'room-2' };
		const { result, rerender } = renderSubscription('room-1');
		act(() => room('room-1').next({ id: 'room-1' }));

		rerender({ rid: 'room-2' });
		expect(result.current).toBeUndefined();

		act(() => room('room-2').next(second));
		expect(result.current).toBe(second);
	});

	it('ignores updates of the previous rid after switching', () => {
		const second = { id: 'room-2' };
		const { result, rerender } = renderSubscription('room-1');
		rerender({ rid: 'room-2' });
		act(() => room('room-2').next(second));

		act(() => room('room-1').next({ id: 'room-1' }));

		expect(result.current).toBe(second);
	});
});
