import { act, renderHook } from '@testing-library/react-native';

import { focusActivePexipCall, useIsPexipCallFull, useIsPexipCallSplit, usePexipCallStore } from '../usePexipCallStore';

const call = { callId: 'call-1', url: 'https://pexip.example/call', rid: 'rid-1', server: 'https://open.rocket.chat' };

describe('usePexipCallStore', () => {
	beforeEach(() => usePexipCallStore.getState().leave());

	it('opens full and keeps the call across layouts', () => {
		usePexipCallStore.getState().open(call);
		expect(usePexipCallStore.getState().layout).toBe('full');

		usePexipCallStore.getState().split();
		expect(usePexipCallStore.getState().layout).toBe('split');
		expect(usePexipCallStore.getState().call).toMatchObject({ callId: 'call-1', rid: 'rid-1' });

		usePexipCallStore.getState().expand();
		expect(usePexipCallStore.getState().layout).toBe('full');
	});

	it('clears the call on leave', () => {
		usePexipCallStore.getState().open(call);
		usePexipCallStore.getState().split();
		usePexipCallStore.getState().leave();
		expect(usePexipCallStore.getState().call).toBeNull();
		expect(usePexipCallStore.getState().layout).toBe('full');
	});

	it('records when the call was opened', () => {
		jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
		usePexipCallStore.getState().open(call);
		expect(usePexipCallStore.getState().call?.startedAt).toBe(1_700_000_000_000);
		jest.restoreAllMocks();
	});

	it('opens full even after a split was left behind', () => {
		usePexipCallStore.getState().split();
		usePexipCallStore.getState().open(call);
		expect(usePexipCallStore.getState().layout).toBe('full');
	});

	describe('useIsPexipCallFull', () => {
		it('follows the call and its layout', () => {
			const { result } = renderHook(() => useIsPexipCallFull());
			expect(result.current).toBe(false);

			act(() => usePexipCallStore.getState().open(call));
			expect(result.current).toBe(true);

			act(() => usePexipCallStore.getState().split());
			expect(result.current).toBe(false);

			act(() => usePexipCallStore.getState().expand());
			expect(result.current).toBe(true);

			act(() => usePexipCallStore.getState().leave());
			expect(result.current).toBe(false);
		});
	});

	describe('useIsPexipCallSplit', () => {
		it('is false without a call even when split', () => {
			usePexipCallStore.getState().split();
			const { result } = renderHook(() => useIsPexipCallSplit());
			expect(result.current).toBe(false);
		});

		it('is false while the call is full', () => {
			usePexipCallStore.getState().open(call);
			const { result } = renderHook(() => useIsPexipCallSplit('rid-1'));
			expect(result.current).toBe(false);
		});

		it('is true for any room without a rid', () => {
			usePexipCallStore.getState().open(call);
			usePexipCallStore.getState().split();
			const { result } = renderHook(() => useIsPexipCallSplit());
			expect(result.current).toBe(true);
		});

		it('is true only for the room of the call with a rid', () => {
			usePexipCallStore.getState().open(call);
			usePexipCallStore.getState().split();
			const { result: same } = renderHook(() => useIsPexipCallSplit('rid-1'));
			const { result: other } = renderHook(() => useIsPexipCallSplit('rid-2'));
			expect(same.current).toBe(true);
			expect(other.current).toBe(false);
		});

		it('is false for a room when the call has no room', () => {
			usePexipCallStore.getState().open({ ...call, rid: undefined });
			usePexipCallStore.getState().split();
			const { result } = renderHook(() => useIsPexipCallSplit('rid-1'));
			expect(result.current).toBe(false);
		});
	});

	describe('focusActivePexipCall', () => {
		it('is false without an active call', () => {
			expect(focusActivePexipCall('call-1')).toBe(false);
		});

		it('expands the active call when it is the requested one', () => {
			usePexipCallStore.getState().open(call);
			usePexipCallStore.getState().split();

			expect(focusActivePexipCall('call-1')).toBe(true);
			expect(usePexipCallStore.getState().layout).toBe('full');
		});

		it('keeps another active call untouched', () => {
			usePexipCallStore.getState().open(call);
			usePexipCallStore.getState().split();

			expect(focusActivePexipCall('call-2')).toBe(true);
			expect(usePexipCallStore.getState()).toMatchObject({ layout: 'split', call: { callId: 'call-1' } });
		});
	});
});
