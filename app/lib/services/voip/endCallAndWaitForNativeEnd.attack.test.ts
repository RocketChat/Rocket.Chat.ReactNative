import RNCallKeep from 'react-native-callkeep';

import log from '~/lib/methods/helpers/log';
import { endCallAndWaitForNativeEnd } from './endCallAndWaitForNativeEnd';

let mockIsIOS = true;
jest.mock('~/lib/methods/helpers/deviceInfo', () => {
	const mockDeviceInfo = { ...jest.requireActual('~/lib/methods/helpers/deviceInfo') };
	Object.defineProperty(mockDeviceInfo, 'isIOS', { enumerable: true, get: () => mockIsIOS });
	Object.defineProperty(mockDeviceInfo, 'isAndroid', { enumerable: true, get: () => !mockIsIOS });
	return mockDeviceInfo;
});
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

const mockState = {
	callId: null as string | null,
	nativeAcceptedCallId: null as string | null,
	endCall: jest.fn()
};
jest.mock('./useCallStore', () => ({
	useCallStore: { getState: () => mockState }
}));

const UUID = 'a1b2c3d4-0000-4000-8000-000000000001';
const OTHER = 'ffffffff-0000-4000-8000-000000000002';

type TSub = { event: string; handler: (data: any) => void; removed: boolean; remove: jest.Mock };
let subs: TSub[] = [];
const live = () => subs.filter(s => s.event === 'endCall' && !s.removed);
const fire = (data: any) => live().forEach(s => s.handler(data));
const getCallsMock = () => RNCallKeep.getCalls as unknown as jest.Mock;

const flush = async () => {
	for (let i = 0; i < 50; i++) {
		// eslint-disable-next-line no-await-in-loop
		await Promise.resolve();
	}
};

const track = (p: Promise<void>) => {
	const s = { settled: false, rejected: false, error: undefined as unknown };
	p.then(
		() => {
			s.settled = true;
		},
		e => {
			s.rejected = true;
			s.error = e;
		}
	);
	return s;
};

beforeEach(() => {
	jest.useFakeTimers();
	mockIsIOS = true;
	mockState.callId = UUID;
	mockState.nativeAcceptedCallId = null;
	mockState.endCall = jest.fn();
	subs = [];
	jest.mocked(log).mockClear();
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
	getCallsMock().mockResolvedValue([{ callUUID: UUID, hasEnded: false }]);
});

afterEach(() => {
	jest.clearAllTimers();
	jest.useRealTimers();
});

describe('endCallAndWaitForNativeEnd — attack', () => {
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
		expect(live()).toHaveLength(0);
	});

	it('the endCall event arriving twice: resolves once, listener removed, timer cleared', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		const sub = live()[0];
		sub.handler({ callUUID: UUID });
		sub.handler({ callUUID: UUID });
		await flush();
		expect(s.settled).toBe(true);
		expect(sub.removed).toBe(true);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('event at 3001ms after timeout resolve: nothing is left listening', async () => {
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		await jest.advanceTimersByTimeAsync(3000);
		await flush();
		expect(s.settled).toBe(true);
		expect(live()).toHaveLength(0);
		expect(jest.getTimerCount()).toBe(0);
	});

	it('uses nativeAcceptedCallId when callId is null, matches case-insensitively', async () => {
		mockState.callId = null;
		mockState.nativeAcceptedCallId = UUID.toUpperCase();
		getCallsMock().mockResolvedValue([{ callUUID: UUID.toUpperCase(), hasEnded: false }]);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(false);
		fire({ callUUID: UUID });
		await flush();
		expect(s.settled).toBe(true);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);
	});

	it('callId takes precedence over nativeAcceptedCallId', async () => {
		mockState.callId = UUID;
		mockState.nativeAcceptedCallId = OTHER;
		getCallsMock().mockResolvedValue([{ callUUID: UUID, hasEnded: false }]);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		fire({ callUUID: OTHER });
		await flush();
		expect(s.settled).toBe(false);
		fire({ callUUID: UUID });
		await flush();
		expect(s.settled).toBe(true);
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

	it('uuid is read before ending: endCall clearing the store does not change what we wait for', async () => {
		mockState.endCall = jest.fn(() => {
			mockState.callId = null;
			mockState.nativeAcceptedCallId = null;
		});
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(false);
		fire({ callUUID: UUID });
		await flush();
		expect(s.settled).toBe(true);
	});

	it('store callId changing during the getCalls round trip: waits for the uuid read at the start', async () => {
		let resolveCalls: (v: unknown) => void = () => undefined;
		getCallsMock().mockReturnValue(new Promise(r => (resolveCalls = r)));
		const s = track(endCallAndWaitForNativeEnd());
		mockState.callId = OTHER; // second voice call bound while the CallKit query is pending
		resolveCalls([{ callUUID: UUID, hasEnded: false }]);
		await flush();
		expect(s.settled).toBe(false);
		fire({ callUUID: OTHER });
		await flush();
		expect(s.settled).toBe(false);
		fire({ callUUID: UUID });
		await flush();
		expect(s.settled).toBe(true);
	});

	it('two confirms in a row (re-entrancy): both settle on the single event, no leaked listeners/timers', async () => {
		const a = track(endCallAndWaitForNativeEnd());
		const b = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(live()).toHaveLength(2);
		fire({ callUUID: UUID });
		await flush();
		expect(a.settled).toBe(true);
		expect(b.settled).toBe(true);
		expect(live()).toHaveLength(0);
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
		fire({ callUUID: UUID });
		await flush();
		expect(a.settled).toBe(true);
	});

	it('hasEnded=true entry for the uuid is unknown: no wait', async () => {
		getCallsMock().mockResolvedValue([{ callUUID: UUID, hasEnded: true }]);
		const s = track(endCallAndWaitForNativeEnd());
		await flush();
		expect(s.settled).toBe(true);
		expect(live()).toHaveLength(0);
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
		fire({ callUUID: UUID.toUpperCase() });
		await flush();
		expect(s.settled).toBe(true);
	});
});
