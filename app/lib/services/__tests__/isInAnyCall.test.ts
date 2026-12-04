import { act, renderHook } from '@testing-library/react-native';

import { isInAnyCall, useIsInAnyCall } from '../isInAnyCall';
import { usePexipCallStore } from '../videoConf/usePexipCallStore';
import { isInActiveVoipCall, useIsInActiveVoipCall } from '../voip/isInActiveVoipCall';

jest.mock('../voip/isInActiveVoipCall', () => ({ isInActiveVoipCall: jest.fn(() => false), useIsInActiveVoipCall: jest.fn() }));

describe('isInAnyCall', () => {
	beforeEach(() => {
		usePexipCallStore.getState().leave();
		jest.mocked(isInActiveVoipCall).mockReturnValue(false);
		jest.mocked(useIsInActiveVoipCall).mockReturnValue(false);
	});

	it('is false without a call', () => {
		expect(isInAnyCall()).toBe(false);
	});

	it('is true during a VoIP call', () => {
		jest.mocked(isInActiveVoipCall).mockReturnValue(true);
		expect(isInAnyCall()).toBe(true);
	});

	it('is true during a Pexip call', () => {
		usePexipCallStore
			.getState()
			.open({ callId: 'call-1', url: 'https://pexip.example/call', server: 'https://open.rocket.chat' });
		expect(isInAnyCall()).toBe(true);
	});

	describe('useIsInAnyCall', () => {
		const pexipCall = { callId: 'call-1', url: 'https://pexip.example/call', server: 'https://open.rocket.chat' };

		it('is false without a call', () => {
			const { result } = renderHook(() => useIsInAnyCall());
			expect(result.current).toBe(false);
		});

		it('is true during a VoIP call', () => {
			jest.mocked(useIsInActiveVoipCall).mockReturnValue(true);
			const { result } = renderHook(() => useIsInAnyCall());
			expect(result.current).toBe(true);
		});

		it('follows a Pexip call in full and split layout until it is left', () => {
			const { result } = renderHook(() => useIsInAnyCall());

			act(() => usePexipCallStore.getState().open(pexipCall));
			expect(result.current).toBe(true);

			act(() => usePexipCallStore.getState().split());
			expect(result.current).toBe(true);

			act(() => usePexipCallStore.getState().leave());
			expect(result.current).toBe(false);
		});
	});
});
