import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { TrueSheet } from '@lodev09/react-native-true-sheet';
import { Text, View } from 'react-native';
import { Provider } from 'react-redux';
import { applyMiddleware, createStore } from 'redux';
import createSagaMiddleware from 'redux-saga';

const mockDeferredDismiss: { defer: boolean; pending?: () => void } = { defer: false };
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
					const finish = () => {
						setPresented(false);
						onDidDismiss();
					};
					if (mockDeferredDismiss.defer) {
						mockDeferredDismiss.pending = finish;
					} else {
						finish();
					}
					return Promise.resolve();
				}
			}));
			return <MockView>{presented ? children : null}</MockView>;
		}
	);
	MockTrueSheet.displayName = 'TrueSheet';
	return { __esModule: true, TrueSheet: MockTrueSheet };
});

const mockStartResponse = { current: { success: true, data: { type: 'direct', calleeId: 'peer', callId: 'vc-1' } } as any };
jest.mock('~/lib/services/restApi', () => ({
	videoConferenceStart: jest.fn(() => Promise.resolve(mockStartResponse.current)),
	videoConferenceCancel: jest.fn(() => Promise.resolve({ success: true })),
	notifyUser: jest.fn(() => Promise.resolve(true)),
	mediaCallsStateSignals: jest.fn()
}));
const mockUser = { current: { username: 'peer', avatar: '', uid: 'peer', type: 'd', direct: true } as any };
jest.mock('~/lib/hooks/useUserData', () => ({
	__esModule: true,
	default: () => mockUser.current
}));
jest.mock('~/lib/methods/videoConf', () => ({ videoConfJoin: jest.fn() }));
jest.mock('~/lib/methods/helpers/showToast', () => ({ showToast: jest.fn() }));
jest.mock('~/containers/CallHeader', () => {
	const { Text: MockText } = require('react-native');
	return { CallHeader: ({ title }: { title: string }) => <MockText>{title}</MockText> };
});
jest.mock('~/containers/Ringer', () => ({ __esModule: true, default: () => null, ERingerSounds: { DIALTONE: 'x' } }));
jest.mock('~/containers/Avatar', () => ({ __esModule: true, default: () => null }));
jest.mock('expo-camera', () => ({ CameraView: () => null }));
jest.mock('react-native-webrtc', () => ({ registerGlobals: jest.fn(), mediaDevices: { getUserMedia: jest.fn() } }));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

/* eslint-disable import/first */
import { ActionSheetProvider, showActionSheetRef, hideActionSheetRef } from '~/containers/ActionSheet/Provider';
import { START_A_CALL_SHEET_ID } from '~/lib/constants/videoConf';
import reducers from '~/reducers';
import videoConfRootSaga from '~/sagas/videoConf';
import StartACallActionSheet from '~/lib/hooks/useVideoConf/StartACallActionSheet';
import { useCallStore } from '~/lib/services/voip/useCallStore';
import { notifyUser, videoConferenceCancel } from '~/lib/services/restApi';
import { videoConfJoin } from '~/lib/methods/videoConf';
import { handleVideoConfIncomingWebsocketMessages } from '~/actions/videoConf';
import i18n from '~/i18n';
/* eslint-enable import/first */

const makeStore = () => {
	const sagaMiddleware = createSagaMiddleware();
	const initial = reducers(undefined, { type: '@@INIT' } as any);
	const store = createStore(
		reducers,
		{
			...initial,
			server: { ...initial.server, version: '8.0.0' },
			login: { ...initial.login, user: { ...initial.login.user, id: 'me', username: 'me' } }
		} as any,
		applyMiddleware(sagaMiddleware)
	);
	sagaMiddleware.run(videoConfRootSaga);
	return store;
};

// The sheet content is gone, not just its title switched from Calling back to Start a call
const expectSheetClosed = () => {
	expect(screen.queryByText(i18n.t('Calling'))).toBeNull();
	expect(screen.queryByText(i18n.t('Start_a_call'))).toBeNull();
};

const finishPresent = () => act(() => screen.UNSAFE_getByType(TrueSheet).props.onDidPresent());

const ws = (action: string, callId = 'vc-1') =>
	handleVideoConfIncomingWebsocketMessages({ action: { action, params: { callId, uid: 'peer', rid: 'dm-rid' } } });

describe('video conference saga and the Start a call sheet', () => {
	let store: ReturnType<typeof makeStore>;

	beforeEach(() => {
		jest.mocked(videoConferenceCancel).mockClear();
		jest.mocked(notifyUser).mockClear();
		jest.mocked(videoConfJoin).mockClear();
		mockStartResponse.current = { success: true, data: { type: 'direct', calleeId: 'peer', callId: 'vc-1' } };
		mockUser.current = { username: 'peer', avatar: '', uid: 'peer', type: 'd', direct: true };
		mockDeferredDismiss.defer = false;
		mockDeferredDismiss.pending = undefined;
		useCallStore.getState().reset();
		store = makeStore();
		render(
			<Provider store={store}>
				<ActionSheetProvider>
					<View />
				</ActionSheetProvider>
			</Provider>
		);
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	const openSheet = (roomType = 'd') => {
		act(() =>
			showActionSheetRef({
				id: START_A_CALL_SHEET_ID,
				children: <StartACallActionSheet rid='dm-rid' roomType={roomType as any} autoStart />
			})
		);
		finishPresent();
	};

	const ringing = async () => {
		openSheet();
		await waitFor(() =>
			expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-1', action: 'calling' })])
		);
		expect(screen.getByText(/Calling/)).toBeOnTheScreen();
	};

	describe('saga still closes the sheet', () => {
		it('when the callee rejects', async () => {
			await ringing();
			act(() => {
				store.dispatch(ws('rejected'));
			});
			await waitFor(expectSheetClosed);
		});

		it('when the callee confirms (after accepting)', async () => {
			await ringing();
			act(() => {
				store.dispatch(ws('accepted'));
			});
			await waitFor(() =>
				expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-1', action: 'accepted' })])
			);
			act(() => {
				store.dispatch(ws('confirmed'));
			});
			await waitFor(expectSheetClosed);
			expect(videoConfJoin).toHaveBeenCalledWith('vc-1', false, true, { rid: 'dm-rid' });
		});

		it('when the callee confirms straight away', async () => {
			await ringing();
			act(() => {
				store.dispatch(ws('confirmed'));
			});
			await waitFor(expectSheetClosed);
		});

		it('when the call is joined', async () => {
			await ringing();
			act(() => {
				store.dispatch(ws('join'));
			});
			await waitFor(expectSheetClosed);
			expect(videoConfJoin).toHaveBeenCalled();
			expect(videoConferenceCancel).not.toHaveBeenCalled();
		});

		it('when the call attempts run out', async () => {
			jest.useFakeTimers();
			await ringing();
			for (let i = 0; i < 12; i++) {
				// eslint-disable-next-line no-await-in-loop
				await act(async () => {
					await jest.advanceTimersByTimeAsync(3000);
				});
			}
			expectSheetClosed();
			expect(videoConferenceCancel).toHaveBeenCalledWith('vc-1');
			expect(store.getState().videoConf.calls).toEqual([]);
		});

		it('on a non-direct start', async () => {
			mockStartResponse.current = { success: true, data: { type: 'videoconference', callId: 'vc-group' } };
			mockUser.current = { username: 'room', avatar: '', uid: undefined, type: 'c', direct: false };
			openSheet('c');
			await waitFor(() => expect(videoConfJoin).toHaveBeenCalledWith('vc-group', false, true, { rid: 'dm-rid' }));
			await waitFor(expectSheetClosed);
			expect(store.getState().videoConf.calling).toBe(false);
		});

		it('on a direct room whose server answers with a non-direct conference', async () => {
			mockStartResponse.current = { success: true, data: { type: 'videoconference', callId: 'vc-group' } };
			openSheet();
			await waitFor(() => expect(videoConfJoin).toHaveBeenCalled());
			await waitFor(expectSheetClosed);
		});

		it('does not close an unrelated sheet shown over the ring for messages about another call', async () => {
			await ringing();
			act(() => {
				store.dispatch(ws('join', 'someone-else'));
			});
			expect(screen.getByText(/Calling/)).toBeOnTheScreen();
		});
	});

	describe('a late call store reset while ringing', () => {
		it('does not cancel the ring or unmount the sheet', async () => {
			await ringing();
			act(() => useCallStore.getState().reset());

			expect(screen.getByText(/Calling/)).toBeOnTheScreen();
			expect(videoConferenceCancel).not.toHaveBeenCalled();
			expect(store.getState().videoConf.calling).toBe(true);
		});

		it('repeated resets do not cancel it either', async () => {
			await ringing();
			act(() => useCallStore.getState().reset());
			act(() => useCallStore.getState().reset());
			act(() => useCallStore.getState().reset());

			expect(screen.getByText(/Calling/)).toBeOnTheScreen();
			expect(videoConferenceCancel).not.toHaveBeenCalled();
		});

		it('a reset before the sheet finished presenting does not cancel it', async () => {
			act(() =>
				showActionSheetRef({
					id: START_A_CALL_SHEET_ID,
					children: <StartACallActionSheet rid='dm-rid' roomType={'d' as any} autoStart />
				})
			);
			act(() => useCallStore.getState().reset());
			finishPresent();
			await waitFor(() =>
				expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-1', action: 'calling' })])
			);
			act(() => useCallStore.getState().reset());

			expect(screen.getByText(/Calling/)).toBeOnTheScreen();
			expect(videoConferenceCancel).not.toHaveBeenCalled();
		});

		it('a reset while the call sheet is queued behind a closing sheet does not drop it', async () => {
			mockDeferredDismiss.defer = true;
			act(() => showActionSheetRef({ children: <Text>voice call sheet</Text> }));
			finishPresent();
			act(() => hideActionSheetRef());
			act(() =>
				showActionSheetRef({
					id: START_A_CALL_SHEET_ID,
					children: <StartACallActionSheet rid='dm-rid' roomType={'d' as any} autoStart />
				})
			);
			act(() => useCallStore.getState().reset());
			mockDeferredDismiss.defer = false;
			// The voice sheet finishes dismissing; the queued call sheet should then present
			act(() => mockDeferredDismiss.pending?.());
			await act(async () => {
				await new Promise(r => setTimeout(r, 10));
			});
			finishPresent();
			await waitFor(() =>
				expect(store.getState().videoConf.calls).toEqual([expect.objectContaining({ callId: 'vc-1', action: 'calling' })])
			);
			expect(screen.getByText(/Calling/)).toBeOnTheScreen();
			expect(videoConferenceCancel).not.toHaveBeenCalled();
		});

		it('the saga still closes the sheet after a late reset', async () => {
			await ringing();
			act(() => useCallStore.getState().reset());
			act(() => {
				store.dispatch(ws('rejected'));
			});
			await waitFor(expectSheetClosed);
		});
	});

	describe('Cancel still cancels', () => {
		it('tapping Cancel cancels the ring', async () => {
			await ringing();
			fireEvent.press(screen.getByText('Cancel'));
			await waitFor(() => expect(videoConferenceCancel).toHaveBeenCalledWith('vc-1'));
			expect(store.getState().videoConf.calls).toEqual([]);
		});

		it('tapping Cancel after a late reset still cancels the ring', async () => {
			await ringing();
			act(() => useCallStore.getState().reset());
			fireEvent.press(screen.getByText('Cancel'));
			await waitFor(() => expect(videoConferenceCancel).toHaveBeenCalledWith('vc-1'));
		});

		it('tapping Cancel stops further call attempts', async () => {
			jest.useFakeTimers();
			await ringing();
			fireEvent.press(screen.getByText('Cancel'));
			await act(async () => {
				await jest.advanceTimersByTimeAsync(0);
			});
			const callsBefore = jest.mocked(notifyUser).mock.calls.filter(([, p]: any) => p.action === 'call').length;
			for (let i = 0; i < 5; i++) {
				// eslint-disable-next-line no-await-in-loop
				await act(async () => {
					await jest.advanceTimersByTimeAsync(3000);
				});
			}
			const callsAfter = jest.mocked(notifyUser).mock.calls.filter(([, p]: any) => p.action === 'call').length;
			expect(callsAfter).toBe(callsBefore);
		});
	});
});
