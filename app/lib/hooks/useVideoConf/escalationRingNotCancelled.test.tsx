import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import createSagaMiddleware from 'redux-saga';

jest.mock('@lodev09/react-native-true-sheet', () => {
	const { forwardRef, useImperativeHandle, useState } = require('react');
	const { View: MockView } = require('react-native');
	// Like TrueSheet, children are unmounted once the sheet is dismissed
	const MockTrueSheet = forwardRef(
		({ children, onDidDismiss }: { children: unknown; onDidDismiss: () => void }, ref: unknown) => {
			const [presented, setPresented] = useState(false);
			useImperativeHandle(ref, () => ({
				present: () => {
					setPresented(true);
					return Promise.resolve();
				},
				dismiss: () => {
					setPresented(false);
					onDidDismiss();
					return Promise.resolve();
				}
			}));
			return <MockView>{presented ? children : null}</MockView>;
		}
	);
	MockTrueSheet.displayName = 'TrueSheet';
	return { __esModule: true, TrueSheet: MockTrueSheet };
});
jest.mock('~/lib/services/restApi', () => ({
	videoConferenceStart: jest.fn(() =>
		Promise.resolve({ success: true, data: { type: 'direct', calleeId: 'peer', callId: 'vc-2' } })
	),
	videoConferenceCancel: jest.fn(() => Promise.resolve({ success: true })),
	videoConferenceGetCapabilities: jest.fn(() => Promise.resolve({ success: true, providerName: 'jitsi' })),
	notifyUser: jest.fn(() => Promise.resolve(true)),
	mediaCallsStateSignals: jest.fn()
}));
jest.mock('~/lib/hooks/useUserData', () => ({
	__esModule: true,
	default: () => ({ username: 'peer', avatar: '', uid: 'peer', type: 'd', direct: true })
}));
jest.mock('~/containers/CallHeader', () => {
	const { Text: MockText } = require('react-native');
	return { CallHeader: ({ title }: { title: string }) => <MockText>{title}</MockText> };
});
jest.mock('~/containers/Ringer', () => ({ __esModule: true, default: () => null, ERingerSounds: { DIALTONE: 'x' } }));
jest.mock('~/containers/Avatar', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-camera', () => ({
	CameraView: () => null,
	Camera: { getCameraPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })) }
}));
jest.mock('~/lib/methods/voipCallPermissions', () => ({ requestVoipCallPermissions: jest.fn(() => Promise.resolve()) }));
jest.mock('./useVideoConfCall', () => ({ useVideoConfCall: () => ({ callEnabled: true, roomType: 'd' }) }));
jest.mock('react-native-webrtc', () => ({ registerGlobals: jest.fn(), mediaDevices: { getUserMedia: jest.fn() } }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

/* eslint-disable import/first */
import { ActionSheetProvider, hideActionSheetRef, showActionSheetRef } from '~/containers/ActionSheet/Provider';
import { START_A_CALL_SHEET_ID } from '~/lib/constants/videoConf';
import reducers from '~/reducers';
import videoConfRootSaga from '~/sagas/videoConf';
import { useVideoConf } from './index';
import { useCallStore } from '~/lib/services/voip/useCallStore';
import { mediaSessionInstance } from '~/lib/services/voip/MediaSessionInstance';
import { videoConferenceCancel } from '~/lib/services/restApi';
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

const videoCall: { start: () => Promise<void> } = { start: () => Promise.resolve() };
const VideoCallStarter = () => {
	const { startCall } = useVideoConf('dm-rid');
	useEffect(() => {
		videoCall.start = startCall;
	});
	return null;
};

const finishPresent = () => act(() => screen.UNSAFE_getByType(TrueSheet).props.onDidPresent());

describe('escalating a voice call to video', () => {
	let store: ReturnType<typeof makeStore>;

	beforeEach(() => {
		jest.mocked(videoConferenceCancel).mockClear();
		useCallStore.getState().reset();
		useCallStore.getState().resetNativeCallId();
		store = makeStore();
		render(
			<Provider store={store}>
				<ActionSheetProvider>
					<VideoCallStarter />
				</ActionSheetProvider>
			</Provider>
		);
		useCallStore.getState().setCall(fakeVoiceCall(VOICE_UUID));
	});

	const escalate = async () => {
		act(() => useCallStore.getState().endCall());
		await act(() => videoCall.start());
		finishPresent();
		await waitFor(() =>
			expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-2', action: 'calling' })])
		);
	};

	it('keeps ringing when CallKit reports the voice call ended after the sheet opened', async () => {
		await escalate();

		// CallKit's end for the voice call lands about a second later and resets the call store
		act(() => mediaSessionInstance.endCall(VOICE_UUID));

		expect(screen.getByText(/Calling/)).toBeOnTheScreen();
		expect(videoConferenceCancel).not.toHaveBeenCalled();
		expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-2', action: 'calling' })]);
	});

	it('still closes the sheet and cancels the ring when the user cancels', async () => {
		await escalate();

		fireEvent.press(screen.getByText('Cancel'));
		await waitFor(() => expect(videoConferenceCancel).toHaveBeenCalledWith('vc-2'));
	});

	it('closes the sheet when the video conference saga hides it by id', async () => {
		await escalate();

		act(() => hideActionSheetRef(START_A_CALL_SHEET_ID));

		expect(screen.queryByText(/Calling/)).toBeNull();
		await waitFor(() => expect(videoConferenceCancel).toHaveBeenCalledWith('vc-2'));
	});

	it('leaves a sheet without an id closable by a bare hide', () => {
		act(() => showActionSheetRef({ children: <Text>other sheet</Text> }));
		finishPresent();

		act(() => useCallStore.getState().reset());

		expect(screen.queryByText('other sheet')).toBeNull();
	});
});
