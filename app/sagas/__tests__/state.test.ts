jest.mock('~/lib/methods/helpers/localAuthentication', () => ({
	localAuthenticate: jest.fn(),
	saveLastLocalAuthenticationSession: jest.fn()
}));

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

jest.mock('~/lib/methods/helpers/log', () => ({
	...jest.requireActual('~/lib/methods/helpers/log'),
	__esModule: true,
	default: jest.fn()
}));

import { applyMiddleware, createStore, type AnyAction } from 'redux';
import createSagaMiddleware from 'redux-saga';

import { APP_STATE } from '~/actions/actionsTypes';
import { appStart } from '~/actions/app';
import { loginFailure, loginRequest, loginSuccess } from '~/actions/login';
import { connectSuccess } from '~/actions/connect';
import { selectServerRequest, selectServerSuccess } from '~/actions/server';
import { RootEnum } from '~/definitions/redux/TRootEnum';
import reducers from '~/reducers';
import stateRoot from '../state';
import { localAuthenticate } from '~/lib/methods/helpers/localAuthentication';
import { setUserPresenceOnline, setUserPresenceAway } from '~/lib/services/restApi';
import { recoverSocket } from '~/lib/services/socketHealth';
import { checkPendingNotification } from '~/lib/notifications';
import log from '~/lib/methods/helpers/log';

async function flushSagaMicrotasks(): Promise<void> {
	await Promise.resolve();
	await Promise.resolve();
}

type PreloadedState = Parameters<typeof createStore>[1];

function setupStore(preloadedState?: PreloadedState) {
	const sagaMiddleware = createSagaMiddleware();
	const store = createStore(reducers, preloadedState, applyMiddleware(sagaMiddleware));
	sagaMiddleware.run(stateRoot);
	return store;
}

const HOST = 'https://open.rocket.chat';

describe('state saga — foreground socket recovery', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	function setupReadyStore() {
		const store = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
		store.dispatch(selectServerSuccess({ server: HOST, name: 'open.rocket.chat', version: '6.0.0' }));
		store.dispatch(loginSuccess({ id: 'user-1', token: 'token-abc' } as any));
		store.dispatch(connectSuccess());
		flushSagaMicrotasks();
		return store;
	}

	it('requests recovery once when foregrounding while inside and authenticated', async () => {
		const store = setupReadyStore();

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(recoverSocket).toHaveBeenCalledTimes(1);
		expect(setUserPresenceOnline).toHaveBeenCalledTimes(1);
	});

	it('logs a recovery rejection and still sets presence online', async () => {
		const failure = new Error('reopen failed');
		jest.mocked(recoverSocket).mockRejectedValueOnce(failure);
		const store = setupReadyStore();

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(log).toHaveBeenCalledWith(failure);
		expect(setUserPresenceOnline).toHaveBeenCalledTimes(1);
	});
});

describe('state saga — foreground early exits', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('does nothing when not ROOT_INSIDE', async () => {
		const store = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_OUTSIDE }));
		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(localAuthenticate).not.toHaveBeenCalled();
		expect(setUserPresenceOnline).not.toHaveBeenCalled();
	});

	it('does nothing when not authenticated', async () => {
		const store = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
		store.dispatch(selectServerSuccess({ server: HOST, name: 'open.rocket.chat', version: '6.0.0' }));
		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(localAuthenticate).not.toHaveBeenCalled();
		expect(setUserPresenceOnline).not.toHaveBeenCalled();
	});
});

describe('state saga — background', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('sets presence away when authenticated and inside', async () => {
		const store = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
		store.dispatch(selectServerSuccess({ server: HOST, name: 'open.rocket.chat', version: '6.0.0' }));
		store.dispatch(loginSuccess({ id: 'user-1', token: 'token-abc' } as any));
		store.dispatch(connectSuccess());
		await flushSagaMicrotasks();

		store.dispatch({ type: APP_STATE.BACKGROUND });
		await flushSagaMicrotasks();

		expect(setUserPresenceAway).toHaveBeenCalledTimes(1);
	});
});

describe('state saga — foreground after a failed resume login', () => {
	const RESUME_TOKEN = 'token-abc';
	let dispatched: AnyAction[];

	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		dispatched = [];
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	function setupStoreWithFailedLogin() {
		const sagaMiddleware = createSagaMiddleware();
		const recordActions = () => (next: (action: AnyAction) => AnyAction) => (action: AnyAction) => {
			dispatched.push(action);
			return next(action);
		};
		const store = createStore(reducers, applyMiddleware(recordActions, sagaMiddleware));
		sagaMiddleware.run(stateRoot);
		store.dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
		store.dispatch(selectServerSuccess({ server: HOST, name: 'open.rocket.chat', version: '6.0.0' }));
		store.dispatch(loginSuccess({ id: 'user-1', token: RESUME_TOKEN } as any));
		store.dispatch(connectSuccess());
		store.dispatch(loginFailure({ error: 'too-many-requests' }));
		dispatched.length = 0;
		return store;
	}

	it('resumes login with the stored token when the socket is alive but the last login failed', async () => {
		const store = setupStoreWithFailedLogin();

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(recoverSocket).toHaveBeenCalledTimes(1);
		expect(dispatched).toContainEqual(loginRequest({ resume: RESUME_TOKEN }, false));
	});

	it('leaves the resume login to the connect listener when recovery reopened the socket', async () => {
		jest.mocked(recoverSocket).mockResolvedValueOnce('reopened');
		const store = setupStoreWithFailedLogin();

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(dispatched.map(action => action.type)).not.toContain(loginRequest({ resume: RESUME_TOKEN }).type);
	});

	it('leaves local authentication, pending notifications and presence alone until login succeeds', async () => {
		const store = setupStoreWithFailedLogin();

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(localAuthenticate).not.toHaveBeenCalled();
		expect(checkPendingNotification).not.toHaveBeenCalled();
		expect(setUserPresenceOnline).not.toHaveBeenCalled();
	});

	it('does nothing while a workspace selection is pending', async () => {
		const store = setupStoreWithFailedLogin();
		store.dispatch(selectServerRequest(HOST, '6.0.0', false));
		dispatched.length = 0;

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(recoverSocket).not.toHaveBeenCalled();
		expect(dispatched.map(action => action.type)).not.toContain(loginRequest({ resume: RESUME_TOKEN }).type);
	});

	it('does not resume login when a workspace selection started while the socket was being recovered', async () => {
		let finishRecovery: (outcome: 'confirmed-alive') => void = () => {};
		jest.mocked(recoverSocket).mockImplementationOnce(
			() =>
				new Promise(resolve => {
					finishRecovery = resolve;
				})
		);
		const store = setupStoreWithFailedLogin();

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();
		store.dispatch(selectServerRequest(HOST, '6.0.0', false));
		finishRecovery('confirmed-alive');
		await flushSagaMicrotasks();

		expect(dispatched.map(action => action.type)).not.toContain(loginRequest({ resume: RESUME_TOKEN }).type);
	});

	it('does not resume login when the workspace changed while the socket was being recovered', async () => {
		let finishRecovery: (outcome: 'confirmed-alive') => void = () => {};
		jest.mocked(recoverSocket).mockImplementationOnce(
			() =>
				new Promise(resolve => {
					finishRecovery = resolve;
				})
		);
		const store = setupStoreWithFailedLogin();

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();
		store.dispatch(selectServerSuccess({ server: 'https://other.example.com', name: 'other', version: '6.0.0' }));
		finishRecovery('confirmed-alive');
		await flushSagaMicrotasks();

		expect(dispatched.map(action => action.type)).not.toContain(loginRequest({ resume: RESUME_TOKEN }).type);
	});

	it('does not request a second login while one is already in flight', async () => {
		const store = setupStoreWithFailedLogin();
		store.dispatch(loginRequest({ resume: RESUME_TOKEN }, false));
		dispatched.length = 0;

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(recoverSocket).not.toHaveBeenCalled();
		expect(dispatched.map(action => action.type)).not.toContain(loginRequest({ resume: RESUME_TOKEN }).type);
	});

	it('does not request a login when the user has no stored token', async () => {
		const store = setupStoreWithFailedLogin();
		store.dispatch({ type: 'LOGOUT' });
		dispatched.length = 0;

		store.dispatch({ type: APP_STATE.FOREGROUND });
		await flushSagaMicrotasks();

		expect(recoverSocket).not.toHaveBeenCalled();
		expect(dispatched.map(action => action.type)).not.toContain(loginRequest({ resume: RESUME_TOKEN }).type);
	});
});
