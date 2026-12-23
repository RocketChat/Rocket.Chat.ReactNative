import { takeLatest } from 'redux-saga/effects';
import { call } from 'typed-redux-saga';

import { appSelector } from '../lib/hooks/useAppSelector';
import log from '../lib/methods/helpers/log';
import { localAuthenticate, saveLastLocalAuthenticationSession } from '../lib/methods/helpers/localAuthentication';
import { isLockCheckRunning } from '../lib/methods/helpers/screenLockStore';
import { APP_STATE } from '../actions/actionsTypes';
import { RootEnum } from '../definitions/redux/TRootEnum';
import { recoverSocket } from '../lib/services/socketHealth';
import { setUserPresenceOnline, setUserPresenceAway } from '../lib/services/restApi';
import { checkPendingNotification } from '../lib/notifications';

const isAuthAndConnected = function* isAuthAndConnected() {
	const login = yield* appSelector(state => state.login);
	const meteor = yield* appSelector(state => state.meteor);
	return login.isAuthenticated && meteor.connected;
};

const appHasComeBackToForeground = function* appHasComeBackToForeground() {
	const appRoot = yield* appSelector(state => state.app.root);
	if (appRoot !== RootEnum.ROOT_INSIDE) {
		return;
	}
	// Socket state is deliberately not checked here: a closed socket is the case
	// recoverSocket below exists for.
	const { isAuthenticated } = yield* appSelector(state => state.login);
	if (!isAuthenticated) {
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
		if (!isLockCheckRunning()) {
			yield saveLastLocalAuthenticationSession(server);
		}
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
