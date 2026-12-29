import RNCallKeep from 'react-native-callkeep';
import I18n from 'i18n-js';
import { call as callEffect, delay, put, take as takeEffect, takeLatest } from 'redux-saga/effects';
import { all, call, delay as typedDelay, race, take } from 'typed-redux-saga';
import { type Action } from 'redux';

import { appSelector } from '../lib/hooks/useAppSelector';
import { shareSetParams } from '../actions/share';
import * as types from '../actions/actionsTypes';
import { appInit, appStart, appReady } from '../actions/app';
import { inviteLinksRequest, inviteLinksSetToken } from '../actions/inviteLinks';
import { loginRequest } from '../actions/login';
import { type deepLinkingOpen, type deepLinkingClickCallPush } from '../actions/deepLinking';
import { type TServerModel } from '../definitions/IServer';
import { SubscriptionType } from '../definitions/ISubscription';
import { selectServerRequest, serverInitAdd } from '../actions/server';
import { RootEnum } from '../definitions/redux/TRootEnum';
import { CURRENT_SERVER, getServerUserIdKey } from '../lib/constants/keys';
import database from '../lib/database';
import { getServerById } from '../lib/database/services/Server';
import { getSubscriptionByRoomId } from '../lib/database/services/Subscription';
import { canOpenRoom } from '../lib/methods/canOpenRoom';
import { checkSupportedVersions } from '../lib/methods/checkSupportedVersions';
import { getServerInfo } from '../lib/methods/getServerInfo';
import { isInviteSubscription } from '../lib/methods/isInviteSubscription';
import { getUidDirectMessage } from '../lib/methods/helpers/getUidDirectMessage';
import { normalizeDeepLinkingServerHost } from '../lib/methods/helpers/normalizeDeepLinkingServerHost';
import EventEmitter from '../lib/methods/helpers/events';
import { goRoom, navigateToRoom } from '../lib/methods/helpers/goRoom';
import { getIsMasterDetail } from '../lib/hooks/useMasterDetail';
import { localAuthenticate, logUnlessUserCanceled, UserCanceledError } from '../lib/methods/helpers/localAuthentication';
import log from '../lib/methods/helpers/log';
import { showConfirmationAlert } from '../lib/methods/helpers/info';
import { showToast } from '../lib/methods/helpers/showToast';
import UserPreferences from '../lib/methods/userPreferences';
import { videoConfJoin } from '../lib/methods/videoConf';
import { loginOAuthOrSso } from '../lib/services/connect';
import { notifyUser } from '../lib/services/restApi';
import sdk from '../lib/services/sdk';
import { waitForNavigationReady } from '../lib/navigation/appNavigation';
import { resetVoipState } from '../lib/services/voip/resetVoipState';

type TDeepLinkAction = ReturnType<typeof deepLinkingOpen>;
type TDeepLinkParams = TDeepLinkAction['params'];
type TConsentCopy = (typeof consentCopy)[keyof typeof consentCopy];

const roomTypes: Partial<Record<string, SubscriptionType>> = {
	channel: SubscriptionType.CHANNEL,
	direct: SubscriptionType.DIRECT,
	group: SubscriptionType.GROUP,
	channels: SubscriptionType.OMNICHANNEL
};

const DEEP_LINK_SIGN_IN_TIMEOUT = 60_000;

export const shouldAutoConfirmDeepLinkLogin = (isE2E: boolean, params: Pick<TDeepLinkParams, 'forceLoginPrompt'> = {}) =>
	isE2E && params.forceLoginPrompt !== 'true';

const consentCopy = {
	login: {
		title: 'Deep_link_login_title',
		description: 'Deep_link_login_description',
		confirmationText: 'Login',
		declined: 'Deep_link_login_declined'
	},
	open: {
		title: 'Deep_link_open_title',
		description: 'Deep_link_open_description',
		confirmationText: 'Continue',
		declined: 'Deep_link_open_declined'
	}
};

const confirmDeepLinkConsent = (host: string, params: TDeepLinkParams, copy: TConsentCopy) =>
	new Promise<boolean>(resolve => {
		if (shouldAutoConfirmDeepLinkLogin(process.env.RUNNING_E2E_TESTS === 'true', params)) {
			resolve(true);
			return;
		}
		showConfirmationAlert({
			title: I18n.t(copy.title),
			message: I18n.t(copy.description, { server: host }),
			confirmationText: I18n.t(copy.confirmationText),
			onPress: () => resolve(true),
			onCancel: () => resolve(false)
		});
	});

const handleInviteLink = function* handleInviteLink({
	params,
	requireLogin = false
}: {
	params: TDeepLinkParams;
	requireLogin?: boolean;
}) {
	if (params.path && params.path.startsWith('invite/')) {
		const token = params.path.replace('invite/', '');
		if (requireLogin) {
			yield put(inviteLinksSetToken(token));
		} else {
			yield put(inviteLinksRequest(token));
		}
	}
};

const navigate = function* navigate({ params }: Pick<TDeepLinkAction, 'params'>) {
	if (params.path || params.rid) {
		let type;
		let name;
		let jumpToThreadId;
		if (params.path) {
			// Following this pattern: {channelType}/{channelName}/thread/{threadId}
			[type, name, , jumpToThreadId] = params.path.split('/');
		}
		if (type !== 'invite' || params.rid) {
			const room = yield* call(canOpenRoom, params);
			if (room) {
				const item = {
					name,
					t: type === undefined ? undefined : roomTypes[type],
					roomUserId: getUidDirectMessage(room),
					...room
				};

				const isMasterDetail = getIsMasterDetail();
				const jumpToMessageId = params.messageId;
				yield waitForNavigationReady();
				yield goRoom({ item, isMasterDetail, jumpToMessageId, jumpToThreadId });
			}
		} else {
			yield handleInviteLink({ params });
		}
	}
	yield put(appStart({ root: RootEnum.ROOT_INSIDE }));
};

const endVoipCall = (callId?: string) => {
	resetVoipState();
	if (callId) {
		RNCallKeep.endCall(callId);
	}
};

/**
 * After native VoIP accept fails: reset call state, end CallKit session, land inside root,
 * optionally open DM via same pipeline as deep links (`direct/username`), then toast/dialog per a11y.
 */
const handleVoipAcceptFailed = function* handleVoipAcceptFailed(params: TDeepLinkParams) {
	try {
		const { callId, username } = params;
		endVoipCall(callId);

		yield callEffect(waitForNavigationReady);

		const navigateParams = {
			...params,
			path: username ? `direct/${username}` : params.path
		};
		yield navigate({ params: navigateParams });

		showToast(I18n.t('VoIP_Call_Issue'));
	} catch (e) {
		log(e);
	}
};

const completeDeepLinkNavigation = function* completeDeepLinkNavigation(params: TDeepLinkParams) {
	if (params.voipAcceptFailed) {
		yield callEffect(handleVoipAcceptFailed, params);
	} else {
		yield navigate({ params });
	}
};

const fallbackNavigation = function* fallbackNavigation() {
	const currentRoot = yield* appSelector(state => state.app.root);
	if (currentRoot) {
		return;
	}
	yield put(appInit());
};

const declineDeepLinkConsent = function* declineDeepLinkConsent(copy: TConsentCopy) {
	const currentRoot = yield* appSelector(state => state.app.root);
	if (currentRoot) {
		showToast(I18n.t(copy.declined));
	}
	yield fallbackNavigation();
};

const requiresDeepLinkConsent = (params: TDeepLinkParams, serverRecord: TServerModel | null) => !!params.token || !serverRecord;

const ensureDeepLinkConsent = function* ensureDeepLinkConsent(host: string, params: TDeepLinkParams) {
	const copy = consentCopy[params.token ? 'login' : 'open'];
	const confirmed = yield* call(confirmDeepLinkConsent, host, params, copy);
	if (!confirmed) {
		yield declineDeepLinkConsent(copy);
		return false;
	}
	return true;
};

let consumedOAuthToken: string | undefined;

const handleOAuth = function* handleOAuth({ params }: Pick<TDeepLinkAction, 'params'>) {
	const { credentialToken, credentialSecret } = params;
	if (!credentialToken || !credentialSecret || credentialToken === consumedOAuthToken) {
		return;
	}
	consumedOAuthToken = credentialToken;
	try {
		yield loginOAuthOrSso({ oauth: { credentialToken, credentialSecret } });
	} catch (e) {
		log(e);
	}
};

let consumedSamlToken: string | undefined;

const handleSaml = function* handleSaml({ params }: Pick<TDeepLinkAction, 'params'>) {
	const { credentialToken } = params;
	if (!credentialToken || credentialToken === consumedSamlToken) {
		return;
	}
	consumedSamlToken = credentialToken;
	try {
		yield loginOAuthOrSso({ saml: true, credentialToken });
	} catch (e) {
		log(e);
	}
};

const handleShareExtension = function* handleOpen({ params }: Pick<TDeepLinkAction, 'params'>) {
	const server = UserPreferences.getString(CURRENT_SERVER);
	if (!server || !UserPreferences.getString(getServerUserIdKey(server))) {
		yield put(appInit());
		return;
	}

	yield put(appStart({ root: RootEnum.ROOT_LOADING_SHARE_EXTENSION }));
	try {
		try {
			yield localAuthenticate(server);
		} catch (e) {
			if (!(e instanceof UserCanceledError)) {
				throw e;
			}
			// Unlock canceled or superseded by another lock request — restart the normal flow instead
			// of leaving the share extension stuck on the loading root.
			yield put(appStart({ root: RootEnum.ROOT_LOADING }));
			yield put(appInit());
			return;
		}
		const serverRecord = yield* call(getServerById, server);
		if (!serverRecord) {
			yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
			return;
		}
		yield put(selectServerRequest(server, serverRecord.version));
		if (sdk.host !== server) {
			const { loginSuccess } = yield* race({
				loginSuccess: take(types.LOGIN.SUCCESS),
				loginFailure: take(types.LOGIN.FAILURE),
				selectServerFailure: take(types.SERVER.SELECT_FAILURE),
				logout: take(types.LOGOUT)
			});
			if (!loginSuccess) {
				yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
				return;
			}
		}
		yield put(shareSetParams(params));
		yield put(appStart({ root: RootEnum.ROOT_SHARE_EXTENSION }));
	} catch (e) {
		log(e);
		yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
	}
};

const unlockAndSelectServer = function* unlockAndSelectServer(host: string, version: string, changeServer = false) {
	try {
		yield localAuthenticate(host);
	} catch (e) {
		logUnlessUserCanceled(e);
		yield fallbackNavigation();
		return false;
	}
	yield put(selectServerRequest(host, version, true, changeServer));
	return true;
};

const authenticateAndSelectServer = function* authenticateAndSelectServer(host: string, version: string, changeServer = false) {
	if (!(yield* unlockAndSelectServer(host, version, changeServer))) {
		return false;
	}
	yield takeEffect(types.LOGIN.SUCCESS);
	return true;
};

const isInsideStart = (action: Action & { root?: RootEnum }) =>
	action.type === types.APP.START && action.root === RootEnum.ROOT_INSIDE;

const canShowRoomBeforeLogin = async (
	{ rid, token, voipAcceptFailed }: TDeepLinkParams,
	{ supportedVersions, version }: TServerModel
) => {
	if (!rid || token || voipAcceptFailed) {
		return false;
	}
	if (checkSupportedVersions({ supportedVersions, serverVersion: version }).status === 'expired') {
		return false;
	}
	const subscription = await getSubscriptionByRoomId(rid);
	return !!subscription && !subscription.encrypted && !isInviteSubscription(subscription);
};

const waitForStoredRoom = function* waitForStoredRoom(params: TDeepLinkParams, serverRecord: TServerModel) {
	yield* take(isInsideStart);
	if (!(yield* call(canShowRoomBeforeLogin, params, serverRecord))) {
		yield takeEffect(types.LOGIN.SUCCESS);
	}
};

const waitForStoredRoomOrLogin = function* waitForStoredRoomOrLogin(params: TDeepLinkParams, serverRecord: TServerModel) {
	yield* race({
		storedRoom: call(waitForStoredRoom, params, serverRecord),
		loggedIn: take(types.LOGIN.SUCCESS)
	});
};

const handleKnownServerDeepLink = function* handleKnownServerDeepLink({
	params,
	host,
	version
}: {
	params: TDeepLinkParams;
	host: string;
	version: string;
}) {
	try {
		yield localAuthenticate(host);
		yield put(selectServerRequest(host, version, true, true));
		yield takeEffect(types.LOGIN.SUCCESS);
		yield completeDeepLinkNavigation(params);
	} catch (e) {
		logUnlessUserCanceled(e);
		yield fallbackNavigation();
	}
};

const waitForServerConnection = function* waitForServerConnection() {
	yield takeEffect(types.SERVER.SELECT_SUCCESS);
	const connected = yield* appSelector(state => state.meteor.connected);
	if (!connected) {
		yield takeEffect(types.METEOR.SUCCESS);
	}
	return true;
};

const signInWithDeepLinkToken = function* signInWithDeepLinkToken({
	token,
	hostAlreadyConnected = false
}: {
	token: string;
	hostAlreadyConnected?: boolean;
}) {
	if (!hostAlreadyConnected) {
		const { connected, failed, timedOut } = yield* race({
			connected: call(waitForServerConnection),
			failed: take([types.LOGIN.FAILURE, types.SERVER.SELECT_FAILURE]),
			loggedOut: take(types.LOGOUT),
			timedOut: typedDelay(DEEP_LINK_SIGN_IN_TIMEOUT)
		});
		if (timedOut) {
			showToast(I18n.t('Deep_link_login_timed_out'));
		}
		if (failed) {
			showToast(I18n.t('Deep_link_login_failed'));
		}
		if (!connected) {
			return false;
		}
	}
	yield put(loginRequest({ resume: token }, true));
	const { signedIn, failed } = yield* race({
		signedIn: take(types.LOGIN.SUCCESS),
		failed: take(types.LOGIN.FAILURE),
		loggedOut: take(types.LOGOUT)
	});
	if (failed) {
		showToast(I18n.t('Deep_link_login_failed'));
	}
	return !!signedIn;
};

const handleOpenDifferentServer = function* handleOpenDifferentServer({
	params,
	host,
	server,
	user,
	serverRecord,
	skipLoginConsent
}: {
	params: TDeepLinkParams;
	host: string;
	server: string | null;
	user: string | null;
	serverRecord: TServerModel | null;
	skipLoginConsent?: boolean;
}) {
	// search if deep link's server already exists
	if (user && serverRecord) {
		yield* handleKnownServerDeepLink({ params, host, version: serverRecord.version });
		return;
	}
	if (!skipLoginConsent && requiresDeepLinkConsent(params, serverRecord) && !(yield* call(ensureDeepLinkConsent, host, params))) {
		if (params.voipAcceptFailed) {
			endVoipCall(params.callId);
		}
		return;
	}
	const result = yield* call(getServerInfo, host);
	if (!result.success) {
		if (params.voipAcceptFailed) {
			yield callEffect(handleVoipAcceptFailed, params);
			return;
		}
		yield fallbackNavigation();
		return;
	}
	const hostAlreadyConnected = sdk.host === host;
	if (!hostAlreadyConnected) {
		yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
		yield put(serverInitAdd(server));
		yield delay(1000);
		EventEmitter.emit('NewServer', { server: host });
	}

	if (!params.token) {
		yield handleInviteLink({ params, requireLogin: true });
		return;
	}
	if (!(yield* signInWithDeepLinkToken({ token: params.token, hostAlreadyConnected }))) {
		return;
	}
	yield put(appReady());
	const currentRoot = yield* appSelector(state => state.app.root);
	if (currentRoot !== RootEnum.ROOT_INSIDE) {
		yield* take(isInsideStart);
	}
	yield completeDeepLinkNavigation(params);
};

const handleOpen = function* handleOpen({ params, skipLoginConsent }: TDeepLinkAction) {
	if (params.type === 'shareextension') {
		yield handleShareExtension({ params });
		return;
	}
	if (params.type === 'oauth') {
		yield handleOAuth({ params });
		return;
	}
	if (params.type === 'saml') {
		yield handleSaml({ params });
		return;
	}

	// If there's no host on the deep link params and the app is opened, just call appInit()
	let { host } = params;
	if (!host) {
		if (params.voipAcceptFailed) {
			yield callEffect(handleVoipAcceptFailed, params);
			return;
		}
		yield fallbackNavigation();
		return;
	}

	// If there's host, continue
	host = normalizeDeepLinkingServerHost(host);
	params.host = host;

	const [server, user] = yield* all([
		call([UserPreferences, UserPreferences.getString], CURRENT_SERVER),
		call([UserPreferences, UserPreferences.getString], getServerUserIdKey(host))
	]);

	const serverRecord = yield* call(getServerById, host);

	// TODO: needs better test
	// if deep link is from same server
	if (server === host && user && serverRecord) {
		const connected = yield* appSelector(state => state.server.connected);
		if (!connected) {
			if (!(yield* unlockAndSelectServer(host, serverRecord.version))) {
				return;
			}
			yield* waitForStoredRoomOrLogin(params, serverRecord);
		}
		yield completeDeepLinkNavigation(params);
	} else {
		yield handleOpenDifferentServer({ params, host, server, user, serverRecord, skipLoginConsent });
	}
};

const handleNavigateCallRoom = function* handleNavigateCallRoom({ params }: Pick<TDeepLinkAction, 'params'>) {
	try {
		yield put(appStart({ root: RootEnum.ROOT_INSIDE }));
		const db = database.active;
		const subsCollection = db.get('subscriptions');
		const room = yield* call([subsCollection, subsCollection.find], params.rid!);
		if (room) {
			const isMasterDetail = getIsMasterDetail();
			yield navigateToRoom({ item: room, isMasterDetail });
			const uid = params.caller?._id;
			const { rid, callId, event } = params;
			if (event === 'accept') {
				yield callEffect(notifyUser, `${uid}/video-conference`, {
					action: 'accepted',
					params: { uid, rid, callId }
				});
				yield videoConfJoin(callId!, true, false, { fromPush: true, rid });
			} else if (event === 'decline') {
				yield callEffect(notifyUser, `${uid}/video-conference`, {
					action: 'rejected',
					params: { uid, rid, callId }
				});
			}
		}
	} catch (e) {
		log(e);
	}
};

const handleClickCallPush = function* handleClickCallPush({ params }: ReturnType<typeof deepLinkingClickCallPush>) {
	const host = normalizeDeepLinkingServerHost(params.host);
	if (!host) {
		return;
	}
	params.host = host;

	const [server, user] = yield* all([
		call([UserPreferences, UserPreferences.getString], CURRENT_SERVER),
		call([UserPreferences, UserPreferences.getString], getServerUserIdKey(host))
	]);

	const serverRecord = yield* call(getServerById, host);

	if (server === host && user && serverRecord) {
		const connected = yield* appSelector(state => state.server.connected);
		if (!connected && !(yield* authenticateAndSelectServer(host, serverRecord.version))) {
			return;
		}
		yield handleNavigateCallRoom({ params });
		return;
	}

	if (user && serverRecord) {
		if (yield* authenticateAndSelectServer(host, serverRecord.version, true)) {
			yield handleNavigateCallRoom({ params });
		}
		return;
	}

	if (requiresDeepLinkConsent(params, serverRecord) && !(yield* call(ensureDeepLinkConsent, host, params))) {
		return;
	}
	// if deep link is from a different server
	const result = yield* call(getServerInfo, host);
	if (!result.success) {
		// Fallback to prevent the app from being stuck on splash screen
		yield fallbackNavigation();
		return;
	}
	yield put(appStart({ root: RootEnum.ROOT_OUTSIDE }));
	yield put(serverInitAdd(server));
	yield delay(1000);
	EventEmitter.emit('NewServer', { server: host });
	if (params.token && (yield* signInWithDeepLinkToken({ token: params.token }))) {
		yield handleNavigateCallRoom({ params });
	}
};

const root = function* root() {
	yield takeLatest<TDeepLinkAction>(types.DEEP_LINKING.OPEN, handleOpen);
	yield takeLatest<ReturnType<typeof deepLinkingClickCallPush>>(types.DEEP_LINKING.OPEN_VIDEO_CONF, handleClickCallPush);
};
export default root;
