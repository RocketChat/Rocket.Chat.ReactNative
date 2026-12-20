import { all, call as callEffect, put, takeLatest } from 'redux-saga/effects';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { Q } from '@nozbe/watermelondb';
import valid from 'semver/functions/valid';
import coerce from 'semver/functions/coerce';
import { call, delay, fork, race, take } from 'typed-redux-saga';

import Navigation from '../lib/navigation/appNavigation';
import { LOGOUT, SERVER } from '../actions/actionsTypes';
import {
	type ISelectServerAction,
	type IServerRequestAction,
	selectServerCancel,
	selectServerFailure,
	selectServerRequest,
	selectServerSuccess,
	serverFailure
} from '../actions/server';
import { clearSettings } from '../actions/settings';
import { clearUser, loginRequest, setUser } from '../actions/login';
import { clearActiveUsers } from '../actions/activeUsers';
import database from '../lib/database';
import log, { logServerVersion } from '../lib/methods/helpers/log';
import I18n from '../i18n';
import { applyBasicAuth } from '../lib/methods/serverBasicAuth';
import { appStart } from '../actions/app';
import { setSupportedVersions } from '../actions/supportedVersions';
import UserPreferences from '../lib/methods/userPreferences';
import { encryptionStop } from '../actions/encryption';
import { inquiryReset } from '../ee/omnichannel/actions/inquiry';
import { type IServerInfo, type TServerModel } from '../definitions/IServer';
import { RootEnum } from '../definitions/redux/TRootEnum';
import { CURRENT_SERVER } from '../lib/constants/keys';
import { migrateTokenKeysToServerScoped } from '../lib/methods/migrateTokenKeysToServerScoped';
import { getStoredSession } from '../lib/methods/loggedInServer';
import { checkSupportedVersions } from '../lib/methods/checkSupportedVersions';
import { getLoginSettings, setSettings } from '../lib/methods/getSettings';
import { getServerInfo } from '../lib/methods/getServerInfo';
import { setCustomEmojis } from '../lib/methods/getCustomEmojis';
import { setEnterpriseModules } from '../lib/methods/enterpriseModules';
import { setPermissions } from '../lib/methods/getPermissions';
import { setRoles } from '../lib/methods/getRoles';
import { connect, disconnect, getWebsocketInfo, getLoginServices } from '../lib/services/connect';
import sdk from '../lib/services/sdk';
import { appSelector } from '../lib/hooks/useAppSelector';
import { getServerById } from '../lib/database/services/Server';
import { getLoggedUserById } from '../lib/database/services/LoggedUser';
import { type TLoggedUserModel } from '../definitions/ILoggedUser';
import { applyServerCertificate } from '../lib/methods/helpers/sslPinning';

const getServerVersion = function (version: string | null) {
	let validVersion = valid(version);
	if (validVersion) {
		return validVersion;
	}
	const coercedVersion = coerce(version);
	if (coercedVersion) {
		validVersion = valid(coercedVersion);
	}
	if (validVersion) {
		return validVersion;
	}
	throw new Error('Server version not found');
};

const upsertServer = async function ({ server, serverInfo }: { server: string; serverInfo: IServerInfo }): Promise<TServerModel> {
	const serversDB = database.servers;
	const serversCollection = serversDB.get('servers');
	const serverVersion = getServerVersion(serverInfo.version);
	const record = await getServerById(server);
	if (record) {
		await serversDB.write(async () => {
			await record.update(r => {
				r.version = serverVersion;
				if (serverInfo.supportedVersions) {
					r.supportedVersions = serverInfo.supportedVersions;
					r.supportedVersionsUpdatedAt = new Date();
				}
			});
		});
		return record;
	}

	let newRecord;
	await serversDB.write(async () => {
		newRecord = await serversCollection.create(r => {
			r._raw = sanitizedRaw({ id: server }, serversCollection.schema);
			r.version = serverVersion;
			if (serverInfo.supportedVersions) {
				r.supportedVersions = serverInfo.supportedVersions;
				r.supportedVersionsUpdatedAt = new Date();
			}
		});
	});
	if (newRecord) {
		return newRecord;
	}
	throw new Error('Error creating server record');
};

const getServerInfoSaga = function* getServerInfoSaga({
	server,
	raiseError = true,
	signal
}: {
	server: string;
	raiseError?: boolean;
	signal?: AbortSignal;
}) {
	try {
		const serverInfoResult = yield* call(getServerInfo, server, signal);
		if (raiseError) {
			if (!serverInfoResult.success) {
				yield put(serverFailure(I18n.t('Invalid_URL')));
				return;
			}
			const websocketInfo = yield* call(getWebsocketInfo, { server, signal });
			if (!websocketInfo.success) {
				yield put(serverFailure(I18n.t('Invalid_URL')));
				return;
			}
		}

		let serverRecord: TServerModel | null;
		if (serverInfoResult.success) {
			serverRecord = yield* call(upsertServer, { server, serverInfo: serverInfoResult });
		} else {
			serverRecord = yield* call(getServerById, server);
		}
		if (!serverRecord) {
			throw new Error('Server not found');
		}
		const supportedVersionsResult = yield* call(checkSupportedVersions, {
			supportedVersions: serverRecord.supportedVersions,
			serverVersion: serverRecord.version
		});
		yield put(setSupportedVersions(supportedVersionsResult));

		if (supportedVersionsResult.status === 'expired') {
			disconnect();
		}

		return serverRecord;
	} catch (e) {
		log(e);
		yield put(serverFailure());
	}
};

export const startInsideUnlessSharing = function* startInsideUnlessSharing() {
	const currentRoot = yield* appSelector(state => state.app.root);
	if (currentRoot !== RootEnum.ROOT_SHARE_EXTENSION && currentRoot !== RootEnum.ROOT_LOADING_SHARE_EXTENSION) {
		yield put(appStart({ root: RootEnum.ROOT_INSIDE }));
	}
};

const userFromRecord = (userRecord: TLoggedUserModel, token: string) => ({
	id: userRecord.id,
	token,
	username: userRecord.username,
	name: userRecord.name,
	language: userRecord.language,
	status: userRecord.status,
	statusText: userRecord.statusText,
	roles: userRecord.roles,
	avatarETag: userRecord.avatarETag,
	bio: userRecord.bio,
	nickname: userRecord.nickname,
	requirePasswordChange: userRecord.requirePasswordChange,
	sidebarCategories: userRecord.sidebarCategories
});

const userFromRecordOrToken = (userRecord: TLoggedUserModel | null, token: string) =>
	userRecord ? userFromRecord(userRecord, token) : { token };

const findLoggedUserRecord = async (userId: string) => {
	try {
		return await getLoggedUserById(userId);
	} catch (e) {
		log(e);
		return null;
	}
};

const restoreSessionOfLiveSocket = function* restoreSessionOfLiveSocket(userId: string | null, token: string) {
	const loginBeforeLookup = yield* appSelector(state => state.login);
	if (!userId || loginBeforeLookup.user.token) {
		return false;
	}
	const { userRecord, loggedOut } = yield* race({
		userRecord: call(findLoggedUserRecord, userId),
		loggedOut: take(LOGOUT)
	});
	const { user, isAuthenticated, isFetching } = yield* appSelector(state => state.login);
	if (loggedOut) {
		return true;
	}
	if (user.token) {
		return false;
	}
	yield put(setUser(userRecord ? userFromRecord(userRecord, token) : { id: userId, token }));
	const socketConnected = yield* appSelector(state => state.meteor.connected);
	if (socketConnected && !isAuthenticated && !isFetching) {
		yield put(loginRequest({ resume: token }, false));
	}
	return false;
};

const waitForLogout = function* waitForLogout() {
	yield* take(LOGOUT);
};

const prepareSelection = function* prepareSelection(server: string) {
	const logoutWatcher = yield* fork(waitForLogout);
	yield* call(applyServerCertificate, server);
	yield* call(migrateTokenKeysToServerScoped);
	const loggedOutWhilePreparing = !logoutWatcher.isRunning();
	logoutWatcher.cancel();
	return loggedOutWhilePreparing;
};

const selectLiveWorkspace = function* selectLiveWorkspace(
	server: string,
	userId: string | null,
	token: string,
	loggedOutWhilePreparing: boolean
) {
	applyBasicAuth(server);
	const loggedOut = loggedOutWhilePreparing || (yield* restoreSessionOfLiveSocket(userId, token));
	if (!loggedOut) {
		yield* startInsideUnlessSharing();
	}
	yield put(selectServerCancel());
};

const handleSelectServer = function* handleSelectServer({ server, version, fetchVersion }: ISelectServerAction) {
	try {
		const loggedOutWhilePreparing = yield* prepareSelection(server);
		const { userId, token } = getStoredSession(server);
		if (sdk.host === server && token) {
			yield* selectLiveWorkspace(server, userId, token, loggedOutWhilePreparing);
			return;
		}
		yield put(inquiryReset());
		yield put(encryptionStop());
		yield put(clearActiveUsers());
		let user = null;
		if (userId && token) {
			// search credentials on database
			const userRecord = yield* call(getLoggedUserById, userId);
			user = userFromRecordOrToken(userRecord, token);
		}

		applyBasicAuth(server);

		if (user) {
			yield put(clearSettings());
			yield put(setUser(user));
			yield connect({ server, logoutOnError: true });
			yield* startInsideUnlessSharing();
			UserPreferences.setString(CURRENT_SERVER, server); // only set server after have a user
		} else {
			yield put(clearUser());
			yield connect({ server });
			yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
		}

		// We can't use yield here because fetch of Settings & Custom Emojis is slower
		// and block the selectServerSuccess raising multiples errors
		setSettings();
		setCustomEmojis();
		setPermissions();
		setRoles();
		setEnterpriseModules();

		// We need uniqueId from settings to get cloud info, so setSettings needs to be called first
		let serverInfo;
		if (fetchVersion) {
			serverInfo = yield* getServerInfoSaga({ server, raiseError: false });
		}

		// Return server version even when offline
		const serverVersion = serverInfo?.version || version;

		// we'll set serverVersion as metadata for bugsnag
		logServerVersion(serverVersion);
		yield put(selectServerSuccess({ server, version: serverVersion, name: serverInfo?.name || 'Rocket.Chat' }));
	} catch (e) {
		yield put(selectServerFailure());
		const currentRoot = yield* appSelector(state => state.app.root);
		if (currentRoot !== RootEnum.ROOT_INSIDE && currentRoot !== RootEnum.ROOT_SHARE_EXTENSION) {
			yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
		}
		log(e);
	}
};

const UNANSWERED_HOST_PROBE_TIMEOUT_MS = 30000;

const probeServer = function* probeServer(server: string, signal: AbortSignal) {
	const serverInfo = yield* getServerInfoSaga({ server, signal });
	if (serverInfo) {
		yield all([
			callEffect(getLoginServices, server, signal),
			callEffect(getLoginSettings, { server, serverVersion: serverInfo.version, signal })
		]);
	}
	return serverInfo;
};

const handleServerRequest = function* handleServerRequest({ server, username, fromServerHistory }: IServerRequestAction) {
	const probeController = new AbortController();
	try {
		yield* call(applyServerCertificate, server);
		const { serverInfo, timedOut } = yield* race({
			serverInfo: call(probeServer, server, probeController.signal),
			timedOut: delay(UNANSWERED_HOST_PROBE_TIMEOUT_MS)
		});
		if (timedOut) {
			yield put(serverFailure(I18n.t('Connection_timed_out')));
			return;
		}
		const serversDB = database.servers;
		const serversHistoryCollection = serversDB.get('servers_history');

		if (serverInfo) {
			Navigation.navigate('WorkspaceView');

			const Accounts_iframe_enabled = yield* appSelector(state => state.settings.Accounts_iframe_enabled);
			if (fromServerHistory && !Accounts_iframe_enabled) {
				Navigation.navigate('LoginView', { username });
			}

			yield serversDB.write(async () => {
				try {
					const serversHistory = await serversHistoryCollection.query(Q.where('url', server)).fetch();
					if (!serversHistory?.length) {
						await serversHistoryCollection.create(s => {
							s.url = server;
							s.iconURL = serverInfo.iconURL;
						});
					}
				} catch (e) {
					log(e);
				}
			});
			yield put(selectServerRequest(server, serverInfo.version, false));
		}
	} catch (e) {
		yield put(serverFailure());
		log(e);
	} finally {
		probeController.abort();
	}
};

const root = function* root() {
	yield takeLatest<IServerRequestAction>(SERVER.REQUEST, handleServerRequest);
	yield takeLatest<ISelectServerAction>(SERVER.SELECT_REQUEST, handleSelectServer);
};
export default root;
