import RNCallKeep from 'react-native-callkeep';

import { endCallAndWaitForNativeEnd } from './endCallAndWaitForNativeEnd';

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
const TIMEOUT_MS = 3000;

const platforms = ['ios', 'android'] as const;
const ids = ['callId', 'nativeAcceptedCallId', 'none'] as const;
const getCallsCases = ['match', 'match-hasEnded', 'other-uuid', 'uppercase-match', 'empty', 'undefined', 'reject'] as const;
const events = [
	'none',
	'sync-during-endCall',
	'after 0ms',
	'after 1000ms',
	'after 2999ms',
	'after 3001ms',
	'other-uuid-then-matching at 500ms'
] as const;

type TPlatform = (typeof platforms)[number];
type TId = (typeof ids)[number];
type TGetCalls = (typeof getCallsCases)[number];
type TEvent = (typeof events)[number];

type TSub = { event: string; handler: (data: { callUUID: string }) => void; removed: boolean; remove: jest.Mock };
let subs: TSub[] = [];
const endCallSubs = () => subs.filter(s => s.event === 'endCall');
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

const getCallsMock = () => jest.mocked(RNCallKeep.getCalls as unknown as jest.Mock);

function arrangeGetCalls(c: TGetCalls) {
	switch (c) {
		case 'match':
			return getCallsMock().mockResolvedValue([{ callUUID: UUID, hasEnded: false }]);
		case 'match-hasEnded':
			return getCallsMock().mockResolvedValue([{ callUUID: UUID.toUpperCase(), hasEnded: true }]);
		case 'other-uuid':
			return getCallsMock().mockResolvedValue([{ callUUID: OTHER_UUID.toUpperCase(), hasEnded: false }]);
		case 'uppercase-match':
			return getCallsMock().mockResolvedValue([{ callUUID: UUID.toUpperCase(), hasEnded: false }]);
		case 'empty':
			return getCallsMock().mockResolvedValue([]);
		case 'undefined':
			return getCallsMock().mockResolvedValue(undefined);
		case 'reject':
			return getCallsMock().mockRejectedValue(new Error('CallKit unavailable'));
	}
}

/** Schedules the native events with (fake) timers; returns the test's own timer ids. */
function scheduleEvents(e: TEvent): ReturnType<typeof setTimeout>[] {
	const at = (ms: number, uuid: string) => setTimeout(() => fireEndCall(uuid.toUpperCase()), ms);
	switch (e) {
		case 'none':
		case 'sync-during-endCall':
			return [];
		case 'after 0ms':
			return [at(0, UUID)];
		case 'after 1000ms':
			return [at(1000, UUID)];
		case 'after 2999ms':
			return [at(2999, UUID)];
		case 'after 3001ms':
			return [at(3001, UUID)];
		case 'other-uuid-then-matching at 500ms':
			return [at(100, OTHER_UUID), at(500, UUID)];
	}
}

/** Expected outcome straight from the contract. `resolveAt: null` = resolves with no timer advance at all. */
function expected(
	platform: TPlatform,
	id: TId,
	getCalls: TGetCalls,
	event: TEvent
): { waits: boolean; resolveAt: number | null } {
	const known = getCalls === 'match' || getCalls === 'uppercase-match';
	const waits = platform === 'ios' && id !== 'none' && known;
	if (!waits) {
		return { waits, resolveAt: null };
	}
	switch (event) {
		case 'none':
		case 'after 3001ms':
			return { waits, resolveAt: TIMEOUT_MS };
		case 'sync-during-endCall':
			return { waits, resolveAt: null };
		case 'after 0ms':
			return { waits, resolveAt: 0 };
		case 'after 1000ms':
			return { waits, resolveAt: 1000 };
		case 'after 2999ms':
			return { waits, resolveAt: 2999 };
		case 'other-uuid-then-matching at 500ms':
			return { waits, resolveAt: 500 };
	}
}

const combos: [TPlatform, TId, TGetCalls, TEvent][] = [];
platforms.forEach(p => ids.forEach(i => getCallsCases.forEach(g => events.forEach(e => combos.push([p, i, g, e])))));

beforeEach(() => {
	jest.useFakeTimers();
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
});

afterEach(() => {
	jest.clearAllTimers();
	jest.useRealTimers();
});

describe('endCallAndWaitForNativeEnd — bounded enumeration (platform × id × getCalls × event)', () => {
	it.each(combos)('platform=%s id=%s getCalls=%s event=%s', async (platform, id, getCalls, event) => {
		mockIsIOS = platform === 'ios';
		mockState.callId = id === 'callId' ? UUID : null;
		mockState.nativeAcceptedCallId = id === 'nativeAcceptedCallId' ? UUID : null;
		mockState.endCall = jest.fn(() => {
			if (event === 'sync-during-endCall') {
				fireEndCall(UUID.toUpperCase());
			}
		});
		arrangeGetCalls(getCalls);
		const { waits, resolveAt } = expected(platform, id, getCalls, event);

		const t0 = Date.now();
		const state = { settled: false, rejected: false, at: -1 };
		endCallAndWaitForNativeEnd().then(
			() => {
				state.settled = true;
				state.at = Date.now() - t0;
			},
			() => {
				state.rejected = true;
			}
		);
		const ownTimers = scheduleEvents(event);

		await flush();
		// endCall is never delayed by the wait: only the getCalls round trip precedes it.
		expect(mockState.endCall).toHaveBeenCalledTimes(1);

		if (resolveAt === null) {
			expect(state.settled).toBe(true);
			expect(state.at).toBe(0);
		} else {
			if (resolveAt > 0) {
				await jest.advanceTimersByTimeAsync(resolveAt - 1);
				await flush();
				expect(state.settled).toBe(false);
				await jest.advanceTimersByTimeAsync(1);
			} else {
				await jest.advanceTimersByTimeAsync(0);
			}
			await flush();
			expect(state.settled).toBe(true);
			expect(state.at).toBe(resolveAt);
		}
		expect(state.rejected).toBe(false);
		expect(mockState.endCall).toHaveBeenCalledTimes(1);

		// Every subscription made is removed on settle, and the module leaves no timer behind.
		endCallSubs().forEach(sub => expect(sub.remove).toHaveBeenCalled());
		if (waits) {
			expect(endCallSubs()).toHaveLength(1);
		}
		ownTimers.forEach(t => clearTimeout(t));
		expect(jest.getTimerCount()).toBe(0);
	});
});
