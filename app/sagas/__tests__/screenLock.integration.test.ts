const SERVER = 'https://open.rocket.chat';
const OTHER_SERVER = 'https://other.rocket.chat';
const AUTO_LOCK_SECONDS = 60;
const WITHIN_AUTO_LOCK = 10_000;
const PAST_AUTO_LOCK = 61_000;

interface MockServerRecord {
	id: string;
	version: string;
	autoLock: boolean;
	autoLockTime: number;
	lastLocalAuthenticatedSession: Date | null;
	update: (updater: (record: MockServerRecord) => void) => Promise<void>;
}

const mockServerRecords: Record<string, MockServerRecord> = {};

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		servers: {
			get: () => ({
				find: (id: string) =>
					mockServerRecords[id] ? Promise.resolve(mockServerRecords[id]) : Promise.reject(new Error('Record not found')),
				query: () => ({ fetch: () => Promise.resolve(Object.values(mockServerRecords)) })
			}),
			write: (writer: () => Promise<void>) => writer()
		}
	}
}));

jest.mock('~/lib/services/getServerTimeSync', () => ({ getServerTimeSync: jest.fn() }));

jest.mock('~/lib/services/restApi', () => ({
	setUserPresenceOnline: jest.fn(),
	setUserPresenceAway: jest.fn()
}));

jest.mock('~/lib/notifications', () => ({
	checkPendingNotification: jest.fn(() => Promise.resolve())
}));

jest.mock('~/lib/services/socketHealth', () => ({
	recoverSocket: jest.fn(() => Promise.resolve('confirmed-alive'))
}));

jest.mock('~/lib/methods/helpers/sslPinning', () => ({
	registerCertificates: jest.fn(() => Promise.resolve())
}));

jest.mock('expo-local-authentication', () => ({ isEnrolledAsync: jest.fn(() => Promise.resolve(true)) }));

jest.mock('react-native-bootsplash', () => ({ hide: jest.fn(() => Promise.resolve()) }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import RNBootSplash from 'react-native-bootsplash';
import { type Store } from 'redux';
import { all, call } from 'redux-saga/effects';

import { APP_STATE, SERVER as SERVER_ACTIONS } from '~/actions/actionsTypes';
import { appInit, appStart } from '~/actions/app';
import { connectSuccess, disconnect } from '~/actions/connect';
import { loginSuccess } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { RootEnum } from '~/definitions/redux/TRootEnum';
import { biometricTrustStore } from '~/lib/biometricTrustStore';
import { CURRENT_SERVER, TOKEN_KEY } from '~/lib/constants/keys';
import {
	ATTEMPTS_KEY,
	CHANGE_PASSCODE_EMITTER,
	LOCAL_AUTHENTICATE_EMITTER,
	LOCKED_OUT_TIMER_KEY,
	PASSCODE_KEY
} from '~/lib/constants/localAuthentication';
import EventEmitter from '~/lib/methods/helpers/events';
import { localAuthenticate, logUnlessUserCanceled } from '~/lib/methods/helpers/localAuthentication';
import { useScreenLockStore } from '~/lib/methods/helpers/screenLockStore';
import UserPreferences from '~/lib/methods/userPreferences';
import { getServerTimeSync } from '~/lib/services/getServerTimeSync';
import { setUserPresenceAway } from '~/lib/services/restApi';
import { initStore } from '~/lib/store/auxStore';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';
import initRoot from '../init';
import stateRoot from '../state';

interface UnlockRequest {
	submit: () => void;
	onPasscodeAccepted: (enteredAt: number) => void;
	cancel: () => void;
}

let store: Store;
let dispatchedActions: ReturnType<typeof createRecordingStore>['dispatchedActions'];
let openPrompt: UnlockRequest | null = null;

const showPrompt = (request: UnlockRequest) => {
	const supersededPrompt = openPrompt;
	openPrompt = request;
	supersededPrompt?.cancel();
};

const addServerRecord = (id: string) => {
	const record: MockServerRecord = {
		id,
		version: '8.0.0',
		autoLock: true,
		autoLockTime: AUTO_LOCK_SECONDS,
		lastLocalAuthenticatedSession: new Date(),
		update: updater => {
			updater(record);
			return Promise.resolve();
		}
	};
	mockServerRecords[id] = record;
};

const startProcess = () => {
	cancelSagaTasks();
	openPrompt = null;
	useScreenLockStore.setState(useScreenLockStore.getInitialState(), true);
	({ store, dispatchedActions } = createRecordingStore(function* root() {
		yield all([call(initRoot), call(stateRoot)]);
	}));
	initStore(store);
};

const signIn = () => {
	store.dispatch(selectServerSuccess({ server: SERVER, name: 'open.rocket.chat', version: '8.0.0' }));
	store.dispatch(loginSuccess({ id: 'user-id', token: 'token' } as Parameters<typeof loginSuccess>[0]));
	store.dispatch(connectSuccess());
	store.dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
};

const goToBackground = async () => {
	store.dispatch({ type: APP_STATE.BACKGROUND });
	await flushSagaMicrotasks();
};

const goToForeground = async () => {
	store.dispatch({ type: APP_STATE.FOREGROUND });
	await flushSagaMicrotasks();
};

const passTime = (milliseconds: number) => jest.setSystemTime(Date.now() + milliseconds);

const lockApp = async () => {
	await goToBackground();
	passTime(PAST_AUTO_LOCK);
	await goToForeground();
	expect(openPrompt).not.toBeNull();
};

const enterRightPasscodeBeforeFadeOut = (enteredAt = Date.now()) => {
	const answeredPrompt = openPrompt;
	openPrompt = null;
	answeredPrompt?.onPasscodeAccepted(enteredAt);
	return async () => {
		answeredPrompt?.submit();
		await flushSagaMicrotasks();
	};
};

const enterRightPasscode = async () => {
	const finishFadeOut = enterRightPasscodeBeforeFadeOut();
	await finishFadeOut();
};

const killAndRelaunch = async () => {
	startProcess();
	store.dispatch(appInit());
	await flushSagaMicrotasks();
};

const hasOpenedWorkspace = () => dispatchedActions.some(({ type }) => type === SERVER_ACTIONS.SELECT_REQUEST);

const setServerClockAhead = (milliseconds: number) =>
	jest
		.mocked(getServerTimeSync)
		.mockReset()
		.mockImplementation(() => Promise.resolve(Date.now() + milliseconds));

const delayNextTimeSync = () => {
	const requestedAt = Date.now();
	let answer: (time: number | null) => void = () => undefined;
	jest.mocked(getServerTimeSync).mockImplementationOnce(
		() =>
			new Promise(resolve => {
				answer = resolve;
			})
	);
	return (time: number | null = requestedAt) => answer(time);
};

describe('screen lock across background, foreground and relaunch', () => {
	let promptListener: ReturnType<typeof EventEmitter.addEventListener>;
	let biometrySpies: { mockRestore: () => void }[] = [];

	beforeEach(async () => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		setServerClockAhead(0);
		await AsyncStorage.clear();
		UserPreferences.setString(PASSCODE_KEY, 'passcode-hash');
		UserPreferences.setString(CURRENT_SERVER, SERVER);
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER}`, 'user-id');
		addServerRecord(SERVER);
		addServerRecord(OTHER_SERVER);
		promptListener = EventEmitter.addEventListener(LOCAL_AUTHENTICATE_EMITTER, showPrompt);
		startProcess();
		signIn();
		await flushSagaMicrotasks();
	});

	afterEach(() => {
		biometrySpies.forEach(spy => spy.mockRestore());
		biometrySpies = [];
		cancelSagaTasks();
		EventEmitter.removeListener(LOCAL_AUTHENTICATE_EMITTER, promptListener);
		UserPreferences.removeItem(PASSCODE_KEY);
		UserPreferences.removeItem(CURRENT_SERVER);
		UserPreferences.removeItem(`${TOKEN_KEY}-${SERVER}`);
		jest.useRealTimers();
	});

	it('asks for the passcode after the locked app is sent to the background and killed', async () => {
		await lockApp();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
		expect(hasOpenedWorkspace()).toBe(false);
	});

	it('asks for the passcode when the app is left and killed before the lock check finishes', async () => {
		await goToBackground();
		passTime(PAST_AUTO_LOCK);
		delayNextTimeSync();
		await goToForeground();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
		expect(hasOpenedWorkspace()).toBe(false);
	});

	it('keeps the wrong-passcode count and the lockout when the locked app goes to the background and back', async () => {
		await lockApp();
		await AsyncStorage.setItem(ATTEMPTS_KEY, '6');
		await AsyncStorage.setItem(LOCKED_OUT_TIMER_KEY, new Date().toISOString());

		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);
		await goToForeground();

		expect(openPrompt).not.toBeNull();
		await expect(AsyncStorage.getItem(ATTEMPTS_KEY)).resolves.toBe('6');
		await expect(AsyncStorage.getItem(LOCKED_OUT_TIMER_KEY)).resolves.not.toBeNull();
	});

	it('keeps the prompt for another workspace and its wrong-passcode count when the current one is not due to lock', async () => {
		passTime(PAST_AUTO_LOCK);
		await goToBackground();
		await goToForeground();
		const sessionBeforeSwitch = mockServerRecords[SERVER].lastLocalAuthenticatedSession;
		localAuthenticate(OTHER_SERVER).catch(logUnlessUserCanceled);
		await flushSagaMicrotasks();
		const otherWorkspacePrompt = openPrompt;
		expect(otherWorkspacePrompt).not.toBeNull();
		await AsyncStorage.setItem(ATTEMPTS_KEY, '5');

		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);
		await goToForeground();

		expect(openPrompt).toBe(otherWorkspacePrompt);
		await expect(AsyncStorage.getItem(ATTEMPTS_KEY)).resolves.toBe('5');
		expect(mockServerRecords[SERVER].lastLocalAuthenticatedSession).toEqual(sessionBeforeSwitch);
	});

	it('sets the user as away when the locked app goes to the background', async () => {
		await lockApp();
		jest.mocked(setUserPresenceAway).mockClear();

		await goToBackground();

		expect(setUserPresenceAway).toHaveBeenCalledTimes(1);
	});

	it('reopens without the passcode within the auto-lock time after the right passcode', async () => {
		await lockApp();
		await AsyncStorage.setItem(ATTEMPTS_KEY, '2');
		await enterRightPasscode();
		passTime(PAST_AUTO_LOCK);
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).toBeNull();
		expect(hasOpenedWorkspace()).toBe(true);
		await expect(AsyncStorage.getItem(ATTEMPTS_KEY)).resolves.toBeNull();
	});

	it('counts the app as unlocked again after a lock check that needs no passcode', async () => {
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);
		await goToForeground();
		passTime(PAST_AUTO_LOCK);
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await goToForeground();

		expect(openPrompt).toBeNull();
	});

	it('asks for the passcode after a kill when an older lock check answers behind the prompt of another workspace', async () => {
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);
		const answerOlderCheck = delayNextTimeSync();
		await goToForeground();
		mockServerRecords[OTHER_SERVER].lastLocalAuthenticatedSession = new Date(Date.now() - PAST_AUTO_LOCK);
		localAuthenticate(OTHER_SERVER).catch(logUnlessUserCanceled);
		await flushSagaMicrotasks();
		expect(openPrompt).not.toBeNull();
		answerOlderCheck();
		await flushSagaMicrotasks();
		passTime(PAST_AUTO_LOCK);
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
	});

	it('asks for the passcode after a kill when an older lock check answers behind the prompt of the same workspace', async () => {
		await goToBackground();
		passTime(PAST_AUTO_LOCK - 2_000);
		const answerOlderCheck = delayNextTimeSync();
		await goToForeground();
		await goToBackground();
		passTime(2_000);
		await goToForeground();
		expect(openPrompt).not.toBeNull();
		answerOlderCheck();
		await flushSagaMicrotasks();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
	});

	it('asks for the passcode after a kill when the app starts over behind the prompt of another workspace', async () => {
		mockServerRecords[OTHER_SERVER].lastLocalAuthenticatedSession = new Date(Date.now() - PAST_AUTO_LOCK);
		localAuthenticate(OTHER_SERVER).catch(logUnlessUserCanceled);
		await flushSagaMicrotasks();
		store.dispatch(appInit());
		await flushSagaMicrotasks();
		signIn();
		passTime(PAST_AUTO_LOCK);
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
	});

	it('does not lock an app that was in use until it left when an earlier lock check failed', async () => {
		await goToBackground();
		const serverRecord = mockServerRecords[SERVER];
		delete mockServerRecords[SERVER];
		await goToForeground();
		mockServerRecords[SERVER] = serverRecord;
		passTime(PAST_AUTO_LOCK);
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await goToForeground();

		expect(openPrompt).toBeNull();
	});

	it('clears an old wrong-passcode count when the user chooses a new passcode', async () => {
		UserPreferences.removeItem(PASSCODE_KEY);
		await AsyncStorage.setItem(ATTEMPTS_KEY, '3');
		const choosePasscode = EventEmitter.addEventListener(
			CHANGE_PASSCODE_EMITTER,
			({ submit }: { submit: (passcode: string) => void }) => submit('135790')
		);

		await goToBackground();
		await goToForeground();
		EventEmitter.removeListener(CHANGE_PASSCODE_EMITTER, choosePasscode);

		await expect(AsyncStorage.getItem(ATTEMPTS_KEY)).resolves.toBeNull();
	});

	it('unlocks with one right passcode when a reconnect starts another lock check during the fade-out', async () => {
		await lockApp();
		const answerReconnectCheck = delayNextTimeSync();
		localAuthenticate(SERVER).catch(logUnlessUserCanceled);
		await flushSagaMicrotasks();
		const finishFadeOut = enterRightPasscodeBeforeFadeOut();
		answerReconnectCheck();
		await finishFadeOut();

		expect(openPrompt).toBeNull();
	});

	it('does not ask again when the user unlocks and leaves while disconnected', async () => {
		await lockApp();
		store.dispatch(disconnect());
		const finishFadeOut = enterRightPasscodeBeforeFadeOut();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await goToForeground();
		await finishFadeOut();

		expect(openPrompt).toBeNull();
	});

	it('does not save the session of an older lock check that answers after a newer one passed', async () => {
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);
		const answerOlderCheck = delayNextTimeSync();
		await goToForeground();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);
		await goToForeground();
		const newerSession = mockServerRecords[SERVER].lastLocalAuthenticatedSession;

		answerOlderCheck();
		await flushSagaMicrotasks();

		expect(mockServerRecords[SERVER].lastLocalAuthenticatedSession).toEqual(newerSession);
	});

	it('asks for the passcode after a kill when an older lock check answers while a newer one is about to prompt', async () => {
		await goToBackground();
		passTime(PAST_AUTO_LOCK - 2_000);
		const answerOlderCheck = delayNextTimeSync();
		await goToForeground();
		await goToBackground();
		passTime(2_000);
		let finishHidingSplash: () => void = () => undefined;
		jest.mocked(RNBootSplash.hide).mockImplementationOnce(
			() =>
				new Promise(resolve => {
					finishHidingSplash = resolve;
				})
		);
		await goToForeground();
		answerOlderCheck();
		await flushSagaMicrotasks();
		finishHidingSplash();
		await flushSagaMicrotasks();
		expect(openPrompt).not.toBeNull();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
	});

	it('stays unlocked on a short trip to the background after a prompt that never answered was replaced', async () => {
		await lockApp();
		await goToBackground();
		openPrompt = null;
		await goToForeground();
		expect(openPrompt).not.toBeNull();
		await enterRightPasscode();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await goToForeground();

		expect(openPrompt).toBeNull();
	});

	it('asks for the passcode when it was entered right before leaving for longer than the auto-lock time', async () => {
		await lockApp();
		const enteredAt = Date.now();
		await goToBackground();
		passTime(PAST_AUTO_LOCK);
		const answerForegroundCheck = delayNextTimeSync();
		await goToForeground();
		const finishFadeOut = enterRightPasscodeBeforeFadeOut(enteredAt);
		answerForegroundCheck();
		await finishFadeOut();

		expect(openPrompt).not.toBeNull();
	});

	it('clears the wrong-passcode count when the app is killed while the prompt fades out after the right passcode', async () => {
		await lockApp();
		await AsyncStorage.setItem(ATTEMPTS_KEY, '5');
		enterRightPasscodeBeforeFadeOut();
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).toBeNull();
		await expect(AsyncStorage.getItem(ATTEMPTS_KEY)).resolves.toBeNull();
	});

	it('asks for the passcode after a kill when a slow older prompt replaced a newer one', async () => {
		biometrySpies = [
			jest.spyOn(biometricTrustStore, 'readTrustState').mockReturnValue('enabled'),
			jest.spyOn(biometricTrustStore, 'isEnabled').mockReturnValue(true)
		];
		const hasEnrollment = jest.spyOn(biometricTrustStore, 'hasEnrollment').mockResolvedValue(true);
		biometrySpies.push(hasEnrollment);
		let answerBiometryLookup: (isEnrolled: boolean) => void = () => undefined;
		jest.mocked(LocalAuthentication.isEnrolledAsync).mockImplementationOnce(
			() =>
				new Promise(resolve => {
					answerBiometryLookup = resolve;
				})
		);
		await goToBackground();
		passTime(PAST_AUTO_LOCK);
		await goToForeground();
		await goToBackground();
		hasEnrollment.mockRejectedValueOnce(new Error('keychain busy'));
		await goToForeground();
		const newerPrompt = openPrompt;
		expect(newerPrompt).not.toBeNull();
		answerBiometryLookup(true);
		await flushSagaMicrotasks();
		expect(openPrompt).not.toBe(newerPrompt);
		await goToBackground();
		passTime(WITHIN_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
	});

	it('asks for the passcode when the prompt finishes fading out only after the auto-lock time', async () => {
		await lockApp();
		const finishFadeOut = enterRightPasscodeBeforeFadeOut();
		await goToBackground();
		passTime(PAST_AUTO_LOCK);
		await finishFadeOut();

		await goToForeground();

		expect(openPrompt).not.toBeNull();
	});

	it('saves the moment the passcode was accepted in server time', async () => {
		const serverClockAhead = 300_000;
		setServerClockAhead(serverClockAhead);
		await lockApp();
		const acceptedAt = Date.now();
		const finishFadeOut = enterRightPasscodeBeforeFadeOut();
		await flushSagaMicrotasks();
		passTime(400);

		await finishFadeOut();

		expect(mockServerRecords[SERVER].lastLocalAuthenticatedSession).toEqual(new Date(acceptedAt + serverClockAhead));
	});

	it('asks for the passcode after the auto-lock time when the device clock moved forward behind the prompt', async () => {
		const clockJump = 3_600_000;
		await lockApp();
		passTime(clockJump);
		setServerClockAhead(-clockJump);
		await enterRightPasscode();
		passTime(PAST_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
	});

	it('does not ask again when the app is left during the fade-out and the server clock is ahead', async () => {
		const serverClockAhead = 300_000;
		setServerClockAhead(serverClockAhead);
		await lockApp();
		const answerAfterUnlock = delayNextTimeSync();
		const finishFadeOut = enterRightPasscodeBeforeFadeOut();
		const enteredAt = Date.now();
		await goToBackground();
		answerAfterUnlock(enteredAt + serverClockAhead);
		await finishFadeOut();
		setServerClockAhead(serverClockAhead);
		passTime(WITHIN_AUTO_LOCK);

		await goToForeground();

		expect(openPrompt).toBeNull();
	});

	it('asks for the passcode when the server time requested on unlock is answered after the auto-lock time', async () => {
		await lockApp();
		const answerAfterUnlock = delayNextTimeSync();
		await enterRightPasscode();
		await goToBackground();
		passTime(PAST_AUTO_LOCK);
		answerAfterUnlock(Date.now());
		await flushSagaMicrotasks();
		setServerClockAhead(0);

		await goToForeground();

		expect(openPrompt).not.toBeNull();
	});

	it('does not count a short trip to the background twice when it delays the server time requested on unlock', async () => {
		await lockApp();
		const answerAfterUnlock = delayNextTimeSync();
		await enterRightPasscode();
		await goToBackground();
		passTime(35_000);
		answerAfterUnlock();
		await flushSagaMicrotasks();
		setServerClockAhead(0);

		await goToForeground();

		expect(openPrompt).toBeNull();
	});

	it('asks for the passcode after the auto-lock time when the device clock moved back right after the unlock', async () => {
		const clockJump = 3_600_000;
		await lockApp();
		const answerAfterUnlock = delayNextTimeSync();
		await enterRightPasscode();
		passTime(-clockJump);
		answerAfterUnlock();
		await flushSagaMicrotasks();
		setServerClockAhead(clockJump);
		passTime(PAST_AUTO_LOCK);

		await killAndRelaunch();

		expect(openPrompt).not.toBeNull();
	});

	it('asks for the passcode once when the time answer of a cold launch is handled after a long suspension', async () => {
		mockServerRecords[SERVER].lastLocalAuthenticatedSession = new Date(Date.now() - PAST_AUTO_LOCK);
		const answerLaunchCheck = delayNextTimeSync();
		await killAndRelaunch();
		passTime(PAST_AUTO_LOCK);
		answerLaunchCheck();
		await flushSagaMicrotasks();
		expect(openPrompt).not.toBeNull();
		await enterRightPasscode();

		localAuthenticate(SERVER).catch(logUnlessUserCanceled);
		await flushSagaMicrotasks();

		expect(openPrompt).toBeNull();
	});
});
