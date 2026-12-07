import RNCallKeep from 'react-native-callkeep';

import log from '~/lib/methods/helpers/log';
import { endCallAndWaitForNativeEnd } from './endCallAndWaitForNativeEnd';

jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

let mockIsIOS = true;
jest.mock('~/lib/methods/helpers/deviceInfo', () => {
	const mockDeviceInfo = { ...jest.requireActual('~/lib/methods/helpers/deviceInfo') };
	// Getters (not spread) so each test can flip the platform after the module is loaded.
	Object.defineProperty(mockDeviceInfo, 'isIOS', { enumerable: true, get: () => mockIsIOS });
	Object.defineProperty(mockDeviceInfo, 'isAndroid', { enumerable: true, get: () => !mockIsIOS });
	return mockDeviceInfo;
});

const mockState = {
	callId: null as string | null,
	nativeAcceptedCallId: null as string | null,
	endCall: jest.fn()
};
jest.mock('./useCallStore', () => ({
	useCallStore: { getState: () => mockState }
}));

const UUID = 'a1b2c3d4-0000-4000-8000-000000000001';
const OTHER_UUID = 'ffffffff-0000-4000-8000-000000000002';

type TSub = { event: string; handler: (data: { callUUID: string }) => void; removed: boolean; remove: jest.Mock };
let subs: TSub[] = [];

const endCallSubs = () => subs.filter(s => s.event === 'endCall');
const liveSubs = () => endCallSubs().filter(s => !s.removed);
const fireEndCall = (callUUID: string) => {
	endCallSubs()
		.filter(s => !s.removed)
		.forEach(s => s.handler({ callUUID }));
};

const flush = async () => {
	for (let i = 0; i < 50; i++) {
		// eslint-disable-next-line no-await-in-loop
		await Promise.resolve();
	}
};

const track = (p: Promise<void>) => {
	const t0 = Date.now();
	const s = { settled: false, rejected: false, at: -1 };
	p.then(
		() => {
			s.settled = true;
			s.at = Date.now() - t0;
		},
		() => {
			s.rejected = true;
		}
	);
	return s;
};

const getCallsMock = () => jest.mocked(RNCallKeep.getCalls as unknown as jest.Mock);
const knownCall = (callUUID = UUID.toUpperCase(), hasEnded = false) => [{ callUUID, hasEnded }];

beforeEach(() => {
	jest.useFakeTimers();
	mockIsIOS = true;
	jest.mocked(log).mockClear();
	mockState.callId = UUID;
	mockState.nativeAcceptedCallId = null;
	mockState.endCall = jest.fn();
	subs = [];
	jest.mocked(RNCallKeep.addEventListener).mockReset();
	jest.mocked(RNCallKeep.addEventListener).mockImplementation(((event: string, handler: TSub['handler']) => {
		const sub: TSub = { event, handler, removed: false, remove: jest.fn() };
		sub.remove.mockImplementation(() => {
			sub.removed = true;
		});
		subs.push(sub);
		return sub;
	}) as any);
	getCallsMock().mockReset();
	getCallsMock().mockResolvedValue(knownCall());
});

afterEach(() => {
	jest.clearAllTimers();
	jest.useRealTimers();
});

const expectResolvedWithoutWaiting = async () => {
	const s = track(endCallAndWaitForNativeEnd());
	await flush();
	expect(s.rejected).toBe(false);
	expect(s.settled).toBe(true);
	expect(mockState.endCall).toHaveBeenCalledTimes(1);
	expect(jest.getTimerCount()).toBe(0);
	endCallSubs().forEach(sub => expect(sub.remove).toHaveBeenCalled());
};

describe('endCallAndWaitForNativeEnd — AC3: calls unknown to CallKit resolve without waiting', () => {
	it('AC3: Android resolves without waiting', async () => {
		mockIsIOS = false;
		await expectResolvedWithoutWaiting();
	});

	it('AC3: getCalls returns [] resolves without waiting', async () => {
		getCallsMock().mockResolvedValue([]);
		await expectResolvedWithoutWaiting();
	});

	it('AC3: getCalls returns undefined resolves without waiting', async () => {
		getCallsMock().mockResolvedValue(undefined);
		await expectResolvedWithoutWaiting();
	});

	it('AC3: getCalls rejects resolves without waiting', async () => {
		getCallsMock().mockRejectedValue(new Error('CallKit unavailable'));
		await expectResolvedWithoutWaiting();
	});

	it('AC3: getCalls entry with hasEnded true resolves without waiting', async () => {
		getCallsMock().mockResolvedValue(knownCall(UUID.toUpperCase(), true));
		await expectResolvedWithoutWaiting();
	});

	it('AC3: getCalls with only another uuid resolves without waiting', async () => {
		getCallsMock().mockResolvedValue(knownCall(OTHER_UUID.toUpperCase()));
		await expectResolvedWithoutWaiting();
	});

	it('AC3: no callId and no nativeAcceptedCallId resolves without waiting', async () => {
		mockState.callId = null;
		mockState.nativeAcceptedCallId = null;
		await expectResolvedWithoutWaiting();
	});

	it('AC3: native end event never comes resolves at 3000 ms, not at 2999 ms', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
		await jest.advanceTimersByTimeAsync(2999);
		await flush();
		expect(s.settled).toBe(false);
		await jest.advanceTimersByTimeAsync(1);
		await flush();
		expect(s.settled).toBe(true);
		expect(s.rejected).toBe(false);
		expect(s.at).toBe(3000);
	});
});

describe('endCallAndWaitForNativeEnd — edges', () => {
	it('Edge: uppercase getCalls uuid matches the lowercase call id and waits for the event', async () => {
		getCallsMock().mockResolvedValue(knownCall(UUID.toUpperCase()));
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(false);
		expect(endCallSubs()).toHaveLength(1);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
	});

	it('Edge: uppercase uuid in the native end event matches', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		fireEndCall(UUID.toUpperCase());
		await flush();
		expect(s.settled).toBe(true);
	});

	it('Edge: event for another uuid is ignored, then the matching one resolves', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		fireEndCall(OTHER_UUID);
		await flush();
		expect(s.settled).toBe(false);
		await jest.advanceTimersByTimeAsync(500);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
		expect(s.at).toBe(500);
	});

	it('Edge: event delivered synchronously during endCall() still resolves', async () => {
		mockState.endCall = jest.fn(() => fireEndCall(UUID.toUpperCase()));
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
		expect(s.settled).toBe(true);
		expect(s.at).toBe(0);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('Edge: listener removed and timer cleared on the event path', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(endCallSubs()).toHaveLength(1);
		expect(jest.getTimerCount()).toBe(1);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
		expect(endCallSubs()[0].remove).toHaveBeenCalled();
		expect(jest.getTimerCount()).toBe(0);
	});

	it('Edge: listener removed and timer cleared on the timeout path', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		await jest.advanceTimersByTimeAsync(3000);
		await flush();
		expect(s.settled).toBe(true);
		expect(endCallSubs()).toHaveLength(1);
		expect(endCallSubs()[0].remove).toHaveBeenCalled();
		expect(jest.getTimerCount()).toBe(0);
	});

	it('Edge: getCalls is read before endCall, the listener is subscribed before endCall, and endCall runs once before the wait completes', async () => {
		let subscribedWhenEndCallRan: boolean | null = null;
		mockState.endCall = jest.fn(() => {
			subscribedWhenEndCallRan = endCallSubs().length === 1;
		});
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(getCallsMock()).toHaveBeenCalledTimes(1);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
		expect(getCallsMock().mock.invocationCallOrder[0]).toBeLessThan(mockState.endCall.mock.invocationCallOrder[0]);
		expect(subscribedWhenEndCallRan).toBe(true);
		expect(s.settled).toBe(false);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
	});

	it('Edge: uuid is read before ending, so a store cleared by endCall still waits for the right uuid', async () => {
		mockState.endCall = jest.fn(() => {
			mockState.callId = null;
		});
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
		expect(s.at).toBe(0);
	});

	it('Edge: uses nativeAcceptedCallId when callId is null', async () => {
		mockState.callId = null;
		mockState.nativeAcceptedCallId = UUID;
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
		expect(s.settled).toBe(false);
		fireEndCall(OTHER_UUID);
		await flush();
		expect(s.settled).toBe(false);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
	});

	it('Edge: callId wins over nativeAcceptedCallId', async () => {
		mockState.callId = UUID;
		mockState.nativeAcceptedCallId = OTHER_UUID;
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		fireEndCall(OTHER_UUID);
		await flush();
		expect(s.settled).toBe(false);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
	});
});

describe('endCallAndWaitForNativeEnd — malformed CallKit data, re-entrancy and store changes', () => {
	it.each([
		['entry without callUUID', [{ hasEnded: false }]],
		['null entry', [null]],
		['numeric callUUID', [{ callUUID: 42, hasEnded: false }]],
		['getCalls returns an object', { callUUID: UUID }],
		['getCalls returns null', null]
	])('getCalls malformed (%s): unknown -> endCall once, resolves, no wait', async (_n, value) => {
		getCallsMock().mockResolvedValue(value);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.rejected).toBe(false);
		expect(s.settled).toBe(true);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
		expect(liveSubs()).toHaveLength(0);
	});

	it('the endCall event arriving twice: resolves once, listener removed, timer cleared', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		const sub = liveSubs()[0];
		sub.handler({ callUUID: UUID });
		sub.handler({ callUUID: UUID });
		await flush();
		expect(s.settled).toBe(true);
		expect(sub.removed).toBe(true);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('nativeAcceptedCallId uppercase when callId is null matches case-insensitively', async () => {
		mockState.callId = null;
		mockState.nativeAcceptedCallId = UUID.toUpperCase();
		getCallsMock().mockResolvedValue([{ callUUID: UUID.toUpperCase(), hasEnded: false }]);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(false);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
	});

	it('nativeAcceptedCallId-only but unknown to CallKit: no wait', async () => {
		mockState.callId = null;
		mockState.nativeAcceptedCallId = UUID;
		getCallsMock().mockResolvedValue([]);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(true);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
	});

	it('uuid is read before ending: endCall clearing both ids does not change what we wait for', async () => {
		mockState.endCall = jest.fn(() => {
			mockState.callId = null;
			mockState.nativeAcceptedCallId = null;
		});
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(false);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
	});

	it('store callId changing during the getCalls round trip: waits for the uuid read at the start', async () => {
		let resolveCalls: (v: unknown) => void = () => undefined;
		getCallsMock().mockReturnValue(new Promise(r => (resolveCalls = r)));
		const s = track(endCallAndWaitForNativeEnd());
		mockState.callId = OTHER_UUID; // second voice call bound while the CallKit query is pending
		resolveCalls([{ callUUID: UUID, hasEnded: false }]);
		await flush();
		expect(s.settled).toBe(false);
		fireEndCall(OTHER_UUID);
		await flush();
		expect(s.settled).toBe(false);
		fireEndCall(UUID);
		await flush();
		expect(s.settled).toBe(true);
	});

	it('two confirms in a row (re-entrancy): both settle on the single event, no leaked listeners/timers', async () => {
		const a = track(endCallAndWaitForNativeEnd());
		const b = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(liveSubs()).toHaveLength(2);
		fireEndCall(UUID);
		await flush();
		expect(a.settled).toBe(true);
		expect(b.settled).toBe(true);
		expect(liveSubs()).toHaveLength(0);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('second confirm after the first emptied the store: resolves immediately, no wait', async () => {
		mockState.endCall = jest.fn(() => {
			mockState.callId = null;
		});
		const a = track(endCallAndWaitForNativeEnd());
		await flush();
		const b = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(b.settled).toBe(true);
		expect(a.settled).toBe(false);
		fireEndCall(UUID);
		await flush();
		expect(a.settled).toBe(true);
	});

	it('hasEnded=true entry for the uuid is unknown: no wait, nothing listening', async () => {
		getCallsMock().mockResolvedValue([{ callUUID: UUID, hasEnded: true }]);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(true);
		expect(liveSubs()).toHaveLength(0);
	});

	it('getCalls rejection is logged, then endCall once and resolve', async () => {
		const err = new Error('nope');
		getCallsMock().mockRejectedValue(err);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(log).toHaveBeenCalledWith(err);
		expect(s.settled).toBe(true);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
	});

	it('mixed-case uuid in the store is lowercased for the event match', async () => {
		mockState.callId = UUID.toUpperCase();
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		fireEndCall(UUID.toUpperCase());
		await flush();
		expect(s.settled).toBe(true);
	});
});
