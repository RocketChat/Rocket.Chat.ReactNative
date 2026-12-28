import { put, takeLatest } from 'redux-saga/effects';
import { call } from 'typed-redux-saga';
import RNBootSplash from 'react-native-bootsplash';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { appSelector } from '../lib/hooks/useAppSelector';
import { CURRENT_SERVER, TOKEN_KEY } from '../lib/constants/keys';
import UserPreferences from '../lib/methods/userPreferences';
import { migrateTokenKeysToServerScoped } from '../lib/methods/migrateTokenKeysToServerScoped';
import { isLoggedInServer } from '../lib/methods/loggedInServer';
import { selectServerRequest, serverRequest } from '../actions/server';
import { setAllPreferences } from '../actions/sortPreferences';
import { APP } from '../actions/actionsTypes';
import log from '../lib/methods/helpers/log';
import { localAuthenticate, UserCanceledError } from '../lib/methods/helpers/localAuthentication';
import { runBiometricTrustMigration } from '../lib/biometricTrustStore/migration';
import { appReady, appStart } from '../actions/app';
import { RootEnum } from '../definitions/redux/TRootEnum';
import { getSortPreferences } from '../lib/methods/userPreferencesMethods';
import { deepLinkingClickCallPush } from '../actions/deepLinking';
import { getServerById } from '../lib/database/services/Server';
import { registerCertificates } from '../lib/methods/helpers/sslPinning';

// eslint-disable-next-line no-restricted-imports
import appConfig from '../../app.json';

const PUSH_NOTIFICATION_KEY = 'pushNotification';

export const initLocalSettings = function* initLocalSettings() {
	const sortPreferences = getSortPreferences();
	yield put(setAllPreferences(sortPreferences));
};

const restoreServer = async () => {
	const { server } = appConfig;
	const restoredServer = isLoggedInServer(server) ? await getServerById(server) : null;

	if (restoredServer) {
		try {
			await localAuthenticate(restoredServer.id);
		} catch (e) {
			// A superseded unlock still has a newer modal gating the screen, so keep booting.
			if (!(e instanceof UserCanceledError)) {
				throw e;
			}
		}
	}

	return restoredServer;
};

const getServerToRestore = function* getServerToRestore() {
	try {
		yield* call(migrateTokenKeysToServerScoped);
		return (yield* call(restoreServer)) || null;
	} catch (e) {
		log(e);
		return null;
	}
};

const deliverPendingPushNotification = function* deliverPendingPushNotification(
	restoredServer: Awaited<ReturnType<typeof restoreServer>>
) {
	try {
		const pushNotification = yield* call(AsyncStorage.getItem, PUSH_NOTIFICATION_KEY);
		if (!pushNotification) {
			return;
		}

		yield* call(AsyncStorage.removeItem, PUSH_NOTIFICATION_KEY);

		if (restoredServer) {
			yield put(deepLinkingClickCallPush(JSON.parse(pushNotification) as Parameters<typeof deepLinkingClickCallPush>[0]));
		}
	} catch (e) {
		log(e);
	}
};

const restore = function* restore() {
	yield* call(runBiometricTrustMigration);
	yield* call(registerCertificates);

	const restoredServer = yield* getServerToRestore();

	if (restoredServer) {
		yield put(selectServerRequest(restoredServer.id, restoredServer.version));
	} else {
		UserPreferences.removeItem(TOKEN_KEY);
		UserPreferences.removeItem(CURRENT_SERVER);
		yield put(serverRequest(appConfig.server));
		yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
	}

	yield put(appReady());

	yield* deliverPendingPushNotification(restoredServer);
};

const start = function* start() {
	const currentRoot = yield* appSelector(state => state.app.root);

	if (currentRoot !== RootEnum.ROOT_LOADING_SHARE_EXTENSION) {
		yield RNBootSplash.hide({ fade: true });
	}
};

const root = function* root() {
	yield takeLatest(APP.INIT, restore);
	yield takeLatest(APP.START, start);
	yield takeLatest(APP.INIT_LOCAL_SETTINGS, initLocalSettings);
};
export default root;
