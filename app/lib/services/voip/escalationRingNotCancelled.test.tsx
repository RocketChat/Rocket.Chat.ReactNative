import { act, render, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import createSagaMiddleware from 'redux-saga';
import RNCallKeep from 'react-native-callkeep';

let mockUnmountSheet: (() => void) | null = null;
jest.mock('~/containers/ActionSheet/Provider', () => ({
	// TrueSheet unmounts the sheet's children when it is dismissed
	hideActionSheetRef: jest.fn(() => {
		mockUnmountSheet?.();
		mockUnmountSheet = null;
	}),
	showActionSheetRef: jest.fn(),
	useActionSheet: () => ({ showActionSheet: jest.fn(), hideActionSheet: jest.fn() })
}));
jest.mock('~/lib/services/restApi', () => ({
	videoConferenceStart: jest.fn(() =>
		Promise.resolve({ success: true, data: { type: 'direct', calleeId: 'peer', callId: 'vc-2' } })
	),
	videoConferenceCancel: jest.fn(() => Promise.resolve({ success: true })),
	notifyUser: jest.fn(() => Promise.resolve(true)),
	mediaCallsStateSignals: jest.fn()
}));
jest.mock('~/lib/hooks/useUserData', () => ({
	__esModule: true,
	default: () => ({ username: 'peer', avatar: '', uid: 'peer', type: 'd', direct: true })
}));
jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isIOS: true,
	isAndroid: false
}));
jest.mock('~/containers/CallHeader', () => ({ CallHeader: () => null }));
jest.mock('~/containers/Ringer', () => ({ __esModule: true, default: () => null, ERingerSounds: { DIALTONE: 'x' } }));
jest.mock('~/containers/Avatar', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-camera', () => ({ CameraView: () => null }));
jest.mock('react-native-webrtc', () => ({ registerGlobals: jest.fn(), mediaDevices: { getUserMedia: jest.fn() } }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

/* eslint-disable import/first */
import reducers from '~/reducers';
import videoConfRootSaga from '~/sagas/videoConf';
import StartACallActionSheet from '~/lib/hooks/useVideoConf/StartACallActionSheet';
import { useCallStore } from '~/lib/services/voip/useCallStore';
import { mediaSessionInstance } from '~/lib/services/voip/MediaSessionInstance';
import { videoConferenceCancel } from '~/lib/services/restApi';
import { endCallAndWaitForNativeEnd } from './endCallAndWaitForNativeEnd';
/* eslint-enable import/first */

const VOICE_UUID = 'a1b2c3d4-0000-4000-8000-000000000001';

const fakeVoiceCall = (callId: string) =>
	({
		callId,
		state: 'active',
		hidden: false,
		escalated: false,
		service: 'webrtc',
		features: [],
		localParticipant: { role: 'callee', muted: false, held: false },
		remoteParticipants: [{ muted: false, held: false, contact: { username: 'peer' } }],
		emitter: { on: jest.fn(), off: jest.fn() },
		hangup: jest.fn()
	}) as any;

type TSub = { event: string; handler: (data: { callUUID: string }) => void; removed: boolean; remove: jest.Mock };
let subs: TSub[] = [];
const fireNativeEndCall = (callUUID: string) => {
	subs.filter(s => s.event === 'endCall' && !s.removed).forEach(s => s.handler({ callUUID }));
};

const flushMicrotasks = () =>
	act(async () => {
		for (let i = 0; i < 50; i++) {
			// eslint-disable-next-line no-await-in-loop
			await Promise.resolve();
		}
	});

const makeStore = () => {
	const sagaMiddleware = createSagaMiddleware();
	const initial = reducers(undefined, { type: '@@INIT' } as any);
	const store = createStore(
		reducers,
		{ ...initial, server: { ...initial.server, version: '8.0.0' } } as any,
		applyMiddleware(sagaMiddleware)
	);
	sagaMiddleware.run(videoConfRootSaga);
	return store;
};

describe('escalating an incoming (CallKit-known) voice call to video from CallView', () => {
	beforeEach(() => {
		jest.mocked(videoConferenceCancel).mockClear();
		mockUnmountSheet = null;
		subs = [];
		useCallStore.getState().reset();
		useCallStore.getState().resetNativeCallId();
		jest.mocked(RNCallKeep.addEventListener).mockReset();
		jest.mocked(RNCallKeep.addEventListener).mockImplementation(((event: string, handler: TSub['handler']) => {
			const sub: TSub = { event, handler, removed: false, remove: jest.fn() };
			sub.remove.mockImplementation(() => {
				sub.removed = true;
			});
			subs.push(sub);
			return sub;
		}) as any);
		jest
			.mocked(RNCallKeep.getCalls as unknown as jest.Mock)
			.mockResolvedValue([{ callUUID: VOICE_UUID.toUpperCase(), hasEnded: false }]);
	});

	afterEach(() => {
		jest.useRealTimers();
		(RNCallKeep.endCall as jest.Mock).mockReset();
	});

	const setup = () => {
		const store = makeStore();
		// MediaCallEvents' iOS CallKit 'endCall' handler (registered at app init, i.e. before our listener)
		RNCallKeep.addEventListener('endCall', ({ callUUID }: { callUUID: string }) => mediaSessionInstance.endCall(callUUID));
		useCallStore.getState().setCall(fakeVoiceCall(VOICE_UUID));
		let view: ReturnType<typeof render> | null = null;
		const renderSheet = () => {
			view = render(
				<Provider store={store}>
					<StartACallActionSheet rid='dm-rid' roomType={'d' as any} autoStart />
				</Provider>
			);
			mockUnmountSheet = view.unmount;
		};
		return { store, renderSheet, isSheetRendered: () => view !== null };
	};

	const ringing = (store: ReturnType<typeof makeStore>) =>
		waitFor(() =>
			expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-2', action: 'calling' })])
		);

	it('AC1: the video ring is not cancelled when CallKit reports the voice call ended after the user confirmed', async () => {
		const { store, renderSheet, isSheetRendered } = setup();

		// CallButtons opens the video flow as soon as this promise resolves.
		let readyForVideo = false;
		const opened = endCallAndWaitForNativeEnd().then(() => {
			readyForVideo = true;
		});
		await flushMicrotasks();
		// CallKit's CXEndCallAction has not landed yet, so the video flow must not have been opened.
		expect(readyForVideo).toBe(false);
		expect(isSheetRendered()).toBe(false);

		// MediaCallEvents receives RNCallKeep 'endCall' for the voice call
		await act(async () => {
			fireNativeEndCall(VOICE_UUID);
			await opened;
		});
		expect(readyForVideo).toBe(true);
		expect(videoConferenceCancel).not.toHaveBeenCalled();

		renderSheet();
		await ringing(store);
		await flushMicrotasks();

		expect(videoConferenceCancel).not.toHaveBeenCalled();
		expect(isSheetRendered()).toBe(true);
		expect(mockUnmountSheet).not.toBeNull();
		expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-2', action: 'calling' })]);
	});

	it('control: native end arrives, THEN the sheet opens -> ring alive', async () => {
		const { store, renderSheet } = setup();
		const opened = endCallAndWaitForNativeEnd();
		await flushMicrotasks();
		await act(async () => {
			fireNativeEndCall(VOICE_UUID);
			await opened;
		});
		renderSheet();
		await ringing(store);
		await flushMicrotasks();
		expect(videoConferenceCancel).not.toHaveBeenCalled();
	});

	it('timeout path leaves our own listener removed', async () => {
		jest.useFakeTimers();
		setup();
		const opened = endCallAndWaitForNativeEnd();
		await jest.advanceTimersByTimeAsync(3000);
		await opened;
		expect(subs.filter(s => s.event === 'endCall' && !s.removed)).toHaveLength(1); // only MediaCallEvents' own
	});
});
