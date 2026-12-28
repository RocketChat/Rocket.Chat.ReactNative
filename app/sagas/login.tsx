import {
	all,
	call as callEffect,
	cancel,
	delay,
	fork as forkEffect,
	put,
	race as raceEffect,
	spawn as spawnSaga,
	take as takeEffect,
	takeLatest
} from 'redux-saga/effects';
import { call, delay as typedDelay, fork, race, take } from 'typed-redux-saga';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { Q } from '@nozbe/watermelondb';

import { appSelector } from '../lib/hooks/useAppSelector';
import dayjs from '../lib/dayjs';
import * as types from '../actions/actionsTypes';
import { appStart } from '../actions/app';
import { selectServerRequest, serverFinishAdd, serverInitAdd } from '../actions/server';
import { type loginRequest, loginFailure, loginSuccess, logout as logoutAction, setUser } from '../actions/login';
import { roomsRequest } from '../actions/rooms';
import log, { events, logEvent } from '../lib/methods/helpers/log';
import I18n, { setLanguage } from '../i18n';
import database from '../lib/database';
import { findLoggedInServer } from '../lib/methods/loggedInServer';
import EventEmitter from '../lib/methods/helpers/events';
import { inviteLinksRequest } from '../actions/inviteLinks';
import { showErrorAlert } from '../lib/methods/helpers/info';
import { localAuthenticate, UserCanceledError } from '../lib/methods/helpers/localAuthentication';
import { encryptionInit, encryptionStop } from '../actions/encryption';
import { initTroubleshootingNotification } from '../actions/troubleshootingNotification';
import UserPreferences from '../lib/methods/userPreferences';
import { inquiryRequest, inquiryReset } from '../ee/omnichannel/actions/inquiry';
import { isOmnichannelStatusAvailable } from '../ee/omnichannel/lib';
import { type TLoggedUserModel, type ILoggedUser } from '../definitions/ILoggedUser';
import { type TServerHistoryModel } from '../definitions/IServerHistory';
import { type IUser } from '../definitions/IUser';
import { RootEnum } from '../definitions/redux/TRootEnum';
import sdk from '../lib/services/sdk';
import { CURRENT_SERVER, getServerUserIdKey, getUserTokenKey } from '../lib/constants/keys';
import { getCustomEmojis } from '../lib/methods/getCustomEmojis';
import { getIsMasterDetail } from '../lib/hooks/useMasterDetail';
import { getEnterpriseModules, isOmnichannelModuleAvailable, isVoipModuleAvailable } from '../lib/methods/enterpriseModules';
import { getPermissions } from '../lib/methods/getPermissions';
import { getRoles } from '../lib/methods/getRoles';
import { isTwoFactorCancelled } from '../lib/services/twoFactor/twoFactorCancelled';
import { getSlashCommands } from '../lib/methods/getSlashCommands';
import { getUserPresence, refreshDmUsersPresence, subscribeUsersPresence } from '../lib/methods/getUsersPresence';
import { logout, removeServerData, removeServerDatabase } from '../lib/methods/logout';
import { subscribeSettings } from '../lib/methods/getSettings';
import { disconnect, loginWithPassword, login } from '../lib/services/connect';
import { saveUserProfile, registerPushToken, getUsersRoles, setUserPresenceAway } from '../lib/services/restApi';
import { setUsersRoles } from '../actions/usersRoles';
import { getServerById } from '../lib/database/services/Server';
import { useAppsStore } from '../lib/apps/appsStore';
import appNavigation from '../lib/navigation/appNavigation';
import { showActionSheetRef } from '../containers/ActionSheet/Provider';
import { SupportedVersionsWarning } from '../containers/SupportedVersions/SupportedVersionsWarning';
import { mediaSessionInstance } from '../lib/services/voip/MediaSessionInstance';
import { hasPermission } from '../lib/methods/helpers/hasPermission';
import { mediaSessionStore } from '../lib/services/voip/MediaSessionStore';
import { isInActiveVoipCall } from '../lib/services/voip/isInActiveVoipCall';
import { store as reduxStore } from '../lib/store/auxStore';
import { startInsideUnlessSharing } from './selectServer';

type TLoginRequest = ReturnType<typeof loginRequest>;
type TLoginSuccess = ReturnType<typeof loginSuccess>;
type TLoginError = Record<string, unknown> & { data?: { message?: string }; status?: number };

const loginWithPasswordCall = (args: Parameters<typeof loginWithPassword>[0]) => loginWithPassword(args);
const loginCall = (credentials: Parameters<typeof login>[0]) => login(credentials);
const logoutCall = (args: Parameters<typeof logout>[0]) => logout(args);

const saveCustomFields = function* saveCustomFields(
	registerCustomFields: NonNullable<TLoginRequest['registerCustomFields']>,
	user: Partial<IUser>
) {
	try {
		const updatedUser = yield* call(saveUserProfile, {}, { ...registerCustomFields });
		yield put(setUser({ ...user, ...('user' in updatedUser ? updatedUser.user : undefined) }));
	} catch (e) {
		if (!isTwoFactorCancelled(e)) {
			throw e;
		}
	}
};

const showSupportedVersionsWarning = function* showSupportedVersionsWarning(server: string) {
	const { status: supportedVersionsStatus } = yield* appSelector(state => state.supportedVersions);
	if (supportedVersionsStatus !== 'warn') {
		return;
	}
	const serverRecord = yield* call(getServerById, server);
	const isMasterDetail = getIsMasterDetail();
	if (!serverRecord || dayjs(new Date()).diff(serverRecord?.supportedVersionsWarningAt, 'hours') <= 12) {
		return;
	}

	const serversDB = database.servers;
	yield serversDB.write(async () => {
		await serverRecord.update(r => {
			r.supportedVersionsWarningAt = new Date();
		});
	});
	if (isMasterDetail) {
		appNavigation.navigate('ModalStackNavigator', { screen: 'SupportedVersionsWarning', params: { showCloseButton: true } });
	} else {
		showActionSheetRef({ children: <SupportedVersionsWarning /> });
	}
};

// Login already succeeded by the time this runs, so a superseded unlock must not fall through to
// loginFailure; any other failure still propagates.
const authenticateIgnoringCancel = function* authenticateIgnoringCancel(server: string) {
	try {
		yield localAuthenticate(server);
	} catch (e) {
		if (!(e instanceof UserCanceledError)) {
			throw e;
		}
	}
};

const handleLoginRequestFailure = function* handleLoginRequestFailure(e: unknown, serverAtRequest: string) {
	const currentServer = yield* appSelector(state => state.server.server);
	if (currentServer !== serverAtRequest) {
		return;
	}
	const loginError = e as TLoginError | null | undefined;
	if (loginError?.data?.message && /you've been logged out by the server/i.test(loginError.data.message)) {
		logEvent(events.LOGOUT_BY_SERVER);
		yield put(logoutAction(true, 'Logged_out_by_server'));
	} else if (loginError?.data?.message && /your session has expired/i.test(loginError.data.message)) {
		logEvent(events.LOGOUT_TOKEN_EXPIRED);
		yield put(logoutAction(true, 'Token_expired'));
	} else if (loginError?.status === 401) {
		logEvent(events.LOGIN_DEFAULT_LOGIN_F);
		const userId = yield* appSelector(state => state.login.user.id);
		if (!userId) {
			yield put(loginFailure(e as Record<string, unknown>));
			return;
		}
		yield put(logoutAction(true));
	} else {
		yield put(loginFailure(e as Record<string, unknown>));
	}
};

const handleLoginRequest = function* handleLoginRequest({ credentials, registerCustomFields }: TLoginRequest) {
	logEvent(events.LOGIN_DEFAULT_LOGIN);
	const serverAtRequest = yield* appSelector(state => state.server.server);
	try {
		let result: ILoggedUser;
		if (credentials.resume) {
			result = yield* call(loginCall, credentials);
		} else {
			result = yield* call(loginWithPasswordCall, credentials as Parameters<typeof loginWithPassword>[0]);
		}
		const serverAfterLogin = yield* appSelector(state => state.server.server);
		if (serverAfterLogin !== serverAtRequest) {
			return;
		}
		const { username } = result;
		if (!username) {
			yield put(serverFinishAdd());
			yield put(setUser(result));
			yield put(appStart({ root: RootEnum.ROOT_SET_USERNAME }));
		} else {
			yield* authenticateIgnoringCancel(serverAtRequest);

			// Saves username on server history
			const serversDB = database.servers;
			const serversHistoryCollection = serversDB.get('servers_history');
			const serversCollection = serversDB.get('servers');
			yield serversDB.write(async () => {
				try {
					const serversHistory = await serversHistoryCollection.query(Q.where('url', serverAtRequest)).fetch();
					if (serversHistory?.length) {
						const serverHistoryRecord = serversHistory[0];
						// Get server iconURL from servers table
						let iconURL: string | null | undefined = null;
						try {
							const serverRecord = await serversCollection.find(serverAtRequest);
							iconURL = serverRecord.iconURL;
						} catch (e) {
							// Server record might not exist yet
						}
						// this is updating on every login just to save `updated_at`
						// keeping this server as the most recent on autocomplete order
						await serverHistoryRecord.update((s: TServerHistoryModel) => {
							s.username = username;
							if (iconURL) {
								s.iconURL = iconURL;
							}
						});
					}
				} catch (e) {
					log(e);
				}
			});
			yield put(loginSuccess(result));
			if (registerCustomFields) {
				yield* saveCustomFields(registerCustomFields, result);
			}
		}
	} catch (e) {
		yield* handleLoginRequestFailure(e, serverAtRequest);
	}
};

const subscribeSettingsFork = function* subscribeSettingsFork() {
	try {
		yield subscribeSettings();
	} catch (e) {
		log(e);
	}
};

const fetchPermissions = function* fetchPermissions() {
	try {
		yield getPermissions();
	} catch (e) {
		log(e);
	}
};

const fetchCustomEmojisFork = function* fetchCustomEmojisFork() {
	try {
		yield getCustomEmojis();
	} catch (e) {
		log(e);
	}
};

const fetchRolesFork = function* fetchRolesFork() {
	try {
		sdk.subscribe('stream-roles', 'roles');
		yield getRoles();
	} catch (e) {
		log(e);
	}
};

const fetchAppsFork = function* fetchAppsFork() {
	try {
		sdk.subscribe('stream-apps', 'apps').catch(log);
		const { fetchActionButtons, fetchTranslations } = useAppsStore.getState();
		yield all([callEffect(fetchActionButtons), callEffect(fetchTranslations)]);
	} catch (e) {
		log(e);
	}
};

const fetchSlashCommandsFork = function* fetchSlashCommandsFork() {
	try {
		yield getSlashCommands();
	} catch (e) {
		log(e);
	}
};

const registerPushTokenFork = function* registerPushTokenFork() {
	try {
		yield registerPushToken();
	} catch (e) {
		log(e);
	}
};

const fetchUsersPresenceFork = function* fetchUsersPresenceFork() {
	try {
		yield subscribeUsersPresence();
		yield refreshDmUsersPresence();
	} catch (e) {
		log(e);
	}
};

const fetchEnterpriseModules = function* fetchEnterpriseModules({ user }: Pick<TLoginSuccess, 'user'>) {
	try {
		yield getEnterpriseModules();

		const livechatDisabled = yield* appSelector(state => state.settings.Livechat_enabled === false);
		if (!livechatDisabled && isOmnichannelStatusAvailable(user.statusLivechat) && isOmnichannelModuleAvailable()) {
			yield put(inquiryRequest());
		}
	} catch (e) {
		log(e);
	}
};

const fetchUsersRoles = function* fetchRoomsFork() {
	try {
		const roles = yield* call(getUsersRoles);
		if (Array.isArray(roles) && roles.length) {
			yield put(setUsersRoles(roles));
		}
	} catch (e) {
		log(e);
	}
};

const checkBackgroundAndSetAway = function* checkBackgroundAndSetAway() {
	try {
		const { background, root } = yield* appSelector(state => state.app);
		if (root !== RootEnum.ROOT_INSIDE || !background) {
			return;
		}
		const isAuthenticated = yield* appSelector(state => state.login.isAuthenticated);
		const isConnected = yield* appSelector(state => state.meteor.connected);
		if (!isAuthenticated || !isConnected) {
			return;
		}
		yield setUserPresenceAway();
	} catch (e) {
		log(e);
	}
};

const checkVoipPermission = async () => {
	try {
		const state = reduxStore.getState();
		const userId = state.login.user?.id;
		if (!userId) {
			return;
		}

		const hasPermissions = await hasPermission([
			state.permissions['allow-internal-voice-calls'],
			state.permissions['allow-external-voice-calls']
		]);
		const canUseVoip = isVoipModuleAvailable() && (hasPermissions[0] || hasPermissions[1]);

		if (!canUseVoip) {
			if (!isInActiveVoipCall()) {
				mediaSessionInstance.reset();
			}
			return;
		}
		if (!mediaSessionStore.getCurrentInstance()) {
			mediaSessionInstance.init(userId);
		}
	} catch (e) {
		log(e);
	}
};

const startVoipFork = function* startVoipFork() {
	yield callEffect(checkVoipPermission);

	// Re-check on permission/module changes. selectServer's DB-read phase covers warm relaunches;
	// PERMISSIONS.SET / ENTERPRISE_MODULES.SET cover first-login on a fresh server; PERMISSIONS.UPDATE
	// covers runtime changes pushed by the server (handled in connect.ts's stream-notify-logged listener).
	// Stop on LOGOUT, a new LOGIN.SUCCESS, or SERVER.SELECT_REQUEST so we never leak the saga across
	// workspace switches.
	yield raceEffect({
		recheck: takeLatest([types.PERMISSIONS.SET, types.PERMISSIONS.UPDATE, types.ENTERPRISE_MODULES.SET], checkVoipPermission),
		stop: takeEffect([types.LOGOUT, types.LOGIN.SUCCESS, types.SERVER.SELECT_REQUEST])
	});
};

const handleLoginSuccess = function* handleLoginSuccess({ user }: TLoginSuccess) {
	try {
		yield put(setUser(user));
		const { id: userId, token } = user as Partial<IUser> & Pick<ILoggedUser, 'id' | 'token'>;
		setLanguage(user?.language);

		const server = yield* appSelector(state => state.server.server);
		yield put(roomsRequest());
		yield put(encryptionInit());
		// VoIP must spawn before the awaited fetches so it survives the 2s cancel race in root().
		// On warm relaunch, redux is already populated by selectServer; on cold login, it re-checks
		// when PERMISSIONS.SET / ENTERPRISE_MODULES.SET land.
		yield spawnSaga(startVoipFork);
		yield all([callEffect(fetchPermissions), callEffect(fetchEnterpriseModules, { user })]);
		yield forkEffect(fetchCustomEmojisFork);
		yield forkEffect(fetchRolesFork);
		yield forkEffect(fetchAppsFork);
		yield forkEffect(fetchSlashCommandsFork);
		yield forkEffect(registerPushTokenFork);
		yield forkEffect(fetchUsersPresenceFork);
		yield forkEffect(subscribeSettingsFork);
		yield forkEffect(fetchUsersRoles);
		yield forkEffect(checkBackgroundAndSetAway);
		yield getUserPresence(userId);

		const serversDB = database.servers;
		const usersCollection = serversDB.get('users');
		const u = {
			token: user.token,
			username: user.username,
			name: user.name,
			language: user.language,
			status: user.status,
			statusText: user.statusText,
			roles: user.roles,
			showMessageInMainThread: user.showMessageInMainThread,
			avatarETag: user.avatarETag,
			bio: user.bio,
			nickname: user.nickname,
			requirePasswordChange: user.requirePasswordChange,
			sidebarCategories: user.sidebarCategories
		};
		yield serversDB.write(async () => {
			try {
				const userRecord = await usersCollection.find(userId);
				await userRecord.update((record: TLoggedUserModel) => {
					record._raw = sanitizedRaw(Object.assign({ id: userId }, record._raw), usersCollection.schema);
					Object.assign(record, u);
				});
			} catch (e) {
				await usersCollection.create(record => {
					record._raw = sanitizedRaw({ id: userId }, usersCollection.schema);
					Object.assign(record, u);
				});
			}
		});

		UserPreferences.setString(getServerUserIdKey(server), userId);
		UserPreferences.setString(getUserTokenKey(server, userId), token);
		UserPreferences.setString(CURRENT_SERVER, server);
		EventEmitter.emit('connected');
		yield* startInsideUnlessSharing();
		const inviteLinkToken = yield* appSelector(state => state.inviteLinks.token);
		if (inviteLinkToken) {
			yield put(inviteLinksRequest(inviteLinkToken));
		}
		yield showSupportedVersionsWarning(server);
		yield put(initTroubleshootingNotification());
	} catch (e) {
		log(e);
	}
};

const handleLogout = function* handleLogout({ forcedByServer, message }: ReturnType<typeof logoutAction>) {
	yield put(encryptionStop());
	yield put(appStart({ root: RootEnum.ROOT_LOADING, text: I18n.t('Logging_out') }));
	const server = yield* appSelector(state => state.server.server);
	if (server) {
		try {
			yield callEffect(logoutCall, { server });

			const loggedInServer = yield* call(findLoggedInServer);

			// if the user was logged out by the server
			if (forcedByServer) {
				if (loggedInServer) {
					yield put(serverInitAdd(loggedInServer.id));
				}
				yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
				if (message) {
					showErrorAlert(I18n.t(message), I18n.t('Oops'));
				}
				yield delay(300);
				EventEmitter.emit('NewServer', { server });
			} else {
				if (loggedInServer) {
					yield put(selectServerRequest(loggedInServer.id, loggedInServer.version));
					return;
				}
				yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
			}
		} catch (e) {
			yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
			log(e);
		}
	}
};

const handleSetUser = function* handleSetUser({ user }: ReturnType<typeof setUser>) {
	if ('avatarETag' in user || 'requirePasswordChange' in user) {
		const userId = yield* appSelector(state => state.login.user.id);
		const serversDB = database.servers;
		const userCollections = serversDB.get('users');
		yield serversDB.write(async () => {
			try {
				const record = await userCollections.find(userId!);
				await record.update((userRecord: TLoggedUserModel) => {
					if ('avatarETag' in user) {
						userRecord.avatarETag = user.avatarETag;
					}
					if ('requirePasswordChange' in user) {
						userRecord.requirePasswordChange = user.requirePasswordChange;
					}
				});
			} catch {
				//
			}
		});
	}

	setLanguage(user?.language);

	const livechatDisabled = yield* appSelector(state => state.settings.Livechat_enabled === false);
	if (!livechatDisabled && user?.statusLivechat && isOmnichannelModuleAvailable()) {
		if (isOmnichannelStatusAvailable(user.statusLivechat)) {
			yield put(inquiryRequest());
		} else {
			yield put(inquiryReset());
		}
	}
};

const handleDeleteAccount = function* handleDeleteAccount() {
	yield put(encryptionStop());
	yield put(appStart({ root: RootEnum.ROOT_LOADING, text: I18n.t('Deleting_account') }));
	const server = yield* appSelector(state => state.server.server);
	if (server) {
		try {
			yield callEffect(removeServerData, { server });
			yield callEffect(removeServerDatabase, { server });
			const loggedInServer = yield* call(findLoggedInServer);
			if (loggedInServer) {
				yield put(selectServerRequest(loggedInServer.id, loggedInServer.version));
				return;
			}
			disconnect();
			yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
		} catch (e) {
			disconnect();
			yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
			log(e);
		}
	}
};

const root = function* root() {
	yield takeLatest<TLoginRequest>(types.LOGIN.REQUEST, handleLoginRequest);
	yield takeLatest<ReturnType<typeof logoutAction>>(types.LOGOUT, handleLogout);
	yield takeLatest<ReturnType<typeof setUser>>(types.USER.SET, handleSetUser);
	yield takeLatest(types.DELETE_ACCOUNT, handleDeleteAccount);
	yield takeLatest([types.SERVER.SELECT_SUCCESS, types.SERVER.SELECT_CANCEL], useAppsStore.getState().retrySkippedActionButtons);

	while (true) {
		const params = yield* take<TLoginSuccess>(types.LOGIN.SUCCESS);
		const loginSuccessTask = yield* fork(handleLoginSuccess, params);
		// Only cancel handleLoginSuccess if a workspace switch interrupts it.
		// Cancelling on the 2s timeout would rip the saga before it reaches
		// appStart(ROOT_INSIDE), stranding users on the login screen when
		// permissions/enterprise fetches run long (issue #7333).
		const { selectRequest } = yield* race({
			selectRequest: take(types.SERVER.SELECT_REQUEST),
			timeout: typedDelay(2000)
		});
		if (selectRequest) {
			yield cancel(loginSuccessTask);
		}
	}
};
export default root;
