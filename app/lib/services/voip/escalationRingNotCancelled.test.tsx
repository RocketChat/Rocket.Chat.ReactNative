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
	videoConferenceStart: jest.fn(() => Promise.resolve({ success: true, data: { type: 'direct', calleeId: 'peer', callId: 'vc-2' } })),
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
/* eslint-enable import/first */

const VOICE_UUID = 'a1b2c3d4-0000-4000-8000-000000000001';

/**
 * Until the module exists this falls back to what CallButtons does today (`endCall(); startVideoCall();`),
 * so the test fails on the bug (the ring is cancelled) rather than on a missing file.
 */
function loadEndCallAndWait(): () => Promise<void> {
	try {
		// eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
		return require('./endCallAndWaitForNativeEnd').endCallAndWaitForNativeEnd;
	} catch {
		return () => {
			useCallStore.getState().endCall();
			return Promise.resolve();
		};
	}
}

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

describe('escalating an incoming (CallKit-known) voice call to video from CallView', () => {
	beforeEach(() => {
		jest.mocked(videoConferenceCancel).mockClear();
		mockUnmountSheet = null;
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
		jest.mocked(RNCallKeep.getCalls as unknown as jest.Mock).mockResolvedValue([
			{ callUUID: VOICE_UUID.toUpperCase(), hasEnded: false }
		]);
	});

	it('AC1: the video ring is not cancelled when CallKit reports the voice call ended after the user confirmed', async () => {
		const sagaMiddleware = createSagaMiddleware();
		const initial = reducers(undefined, { type: '@@INIT' } as any);
		const store = createStore(
			reducers,
			{ ...initial, server: { ...initial.server, version: '8.0.0' } } as any,
			applyMiddleware(sagaMiddleware)
		);
		sagaMiddleware.run(videoConfRootSaga);

		// MediaCallEvents' iOS CallKit 'endCall' handler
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

		const ringing = () =>
			waitFor(() =>
				expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-2', action: 'calling' })])
			);

		// CallButtons opens the video flow as soon as this promise resolves.
		const endCallAndWaitForNativeEnd = loadEndCallAndWait();
		let readyForVideo = false;
		const opened = endCallAndWaitForNativeEnd().then(() => {
			readyForVideo = true;
		});
		// CallKit's CXEndCallAction lands ~1-1.5 s after the hangup; a sheet opened before it has time to start ringing.
		await act(async () => {
			await new Promise(resolve => setTimeout(resolve, 200));
		});
		if (readyForVideo) {
			renderSheet();
			await ringing();
		}

		// MediaCallEvents receives RNCallKeep 'endCall' for the voice call
		await act(async () => {
			fireNativeEndCall(VOICE_UUID);
			await opened;
			await new Promise(resolve => setTimeout(resolve, 50));
		});
		expect(videoConferenceCancel).not.toHaveBeenCalled();
		if (!view) {
			renderSheet();
		}

		await waitFor(() =>
			expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-2', action: 'calling' })])
		);
		await act(async () => {
			await new Promise(resolve => setTimeout(resolve, 50));
		});

		expect(videoConferenceCancel).not.toHaveBeenCalled();
		expect(view).not.toBeNull();
		expect(mockUnmountSheet).not.toBeNull();
		expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-2', action: 'calling' })]);
	});
});
