import { takeLatest } from 'redux-saga/effects';
import { call, fork, put } from 'typed-redux-saga';

import { appSelector } from '../lib/hooks/useAppSelector';
import log from '../lib/methods/helpers/log';
import { localAuthenticate, saveLastLocalAuthenticationSession } from '../lib/methods/helpers/localAuthentication';
import { APP_STATE } from '../actions/actionsTypes';
import { loginRequest } from '../actions/login';
import { RootEnum } from '../definitions/redux/TRootEnum';
import { recoverSocket } from '../lib/services/socketHealth';
import { setUserPresenceOnline, setUserPresenceAway } from '../lib/services/restApi';
import { checkPendingNotification } from '../lib/notifications';

const isAuthAndConnected = function* isAuthAndConnected() {
	const login = yield* appSelector(state => state.login);
	const meteor = yield* appSelector(state => state.meteor);
	return login.isAuthenticated && meteor.connected;
};

const recoverSocketAndResumeLogin = function* recoverSocketAndResumeLogin() {
	try {
		const serverBeforeRecovery = yield* appSelector(state => state.server.server);
		const outcome = yield* call(recoverSocket);
		const connectListenerResumesLogin = outcome !== 'confirmed-alive';
		if (connectListenerResumesLogin) {
			return;
		}
		const { server, connecting } = yield* appSelector(state => state.server);
		const { isAuthenticated, isFetching, user } = yield* appSelector(state => state.login);
		if (server !== serverBeforeRecovery || connecting || isAuthenticated || isFetching || !user.token) {
			return;
		}
		yield* put(loginRequest({ resume: user.token }, false));
	} catch (e) {
		log(e);
	}
};

const appHasComeBackToForeground = function* appHasComeBackToForeground() {
	const appRoot = yield* appSelector(state => state.app.root);
	if (appRoot !== RootEnum.ROOT_INSIDE) {
		return;
	}
	// Socket state is deliberately not checked here: a closed socket is the case
	// recoverSocket below exists for.
	const { isAuthenticated, isFetching, user } = yield* appSelector(state => state.login);
	if (!isAuthenticated) {
		const selectingWorkspace = yield* appSelector(state => state.server.connecting);
		if (!isFetching && !selectingWorkspace && user.token) {
			yield* fork(recoverSocketAndResumeLogin);
		}
		return;
	}
	try {
		const server = yield* appSelector(state => state.server.server);
		yield localAuthenticate(server);

		recoverSocket().catch(e => log(e));

		// Check for pending notification when app comes to foreground (Android - notification tap while in background)
		checkPendingNotification().catch(e => log(e));
		return yield* call(setUserPresenceOnline);
	} catch (e) {
		log(e);
	}
};

const appHasComeBackToBackground = function* appHasComeBackToBackground() {
	const appRoot = yield* appSelector(state => state.app.root);
	if (appRoot !== RootEnum.ROOT_INSIDE) {
		return;
	}
	const isReady = yield* isAuthAndConnected();
	if (!isReady) {
		return;
	}
	try {
		const server = yield* appSelector(state => state.server.server);
		yield saveLastLocalAuthenticationSession(server);
		yield setUserPresenceAway();
	} catch (e) {
		log(e);
	}
};

const root = function* root() {
	yield takeLatest(APP_STATE.FOREGROUND, appHasComeBackToForeground);
	yield takeLatest(APP_STATE.BACKGROUND, appHasComeBackToBackground);
};

export default root;
