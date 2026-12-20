jest.mock('~/lib/methods/helpers/sslPinning', () => ({
	applyServerCertificate: jest.fn(() => Promise.resolve())
}));

jest.mock('~/lib/database', () => ({
	active: { get: jest.fn() },
	servers: {
		get: jest.fn(() => ({ query: () => ({ fetch: () => Promise.resolve([{}]) }) })),
		write: (work: () => Promise<unknown>) => work()
	}
}));

jest.mock('~/lib/database/services/LoggedUser', () => ({
	getLoggedUserById: jest.fn()
}));

jest.mock('~/lib/database/services/Server', () => ({
	getServerById: jest.fn()
}));

jest.mock('~/lib/methods/getServerInfo', () => ({
	getServerInfo: jest.fn()
}));

jest.mock('~/lib/methods/getSettings', () => ({
	getLoginSettings: jest.fn(),
	setSettings: jest.fn()
}));

jest.mock('~/lib/methods/getCustomEmojis', () => ({
	setCustomEmojis: jest.fn()
}));

jest.mock('~/lib/methods/getPermissions', () => ({
	setPermissions: jest.fn()
}));

jest.mock('~/lib/methods/getRoles', () => ({
	setRoles: jest.fn()
}));

jest.mock('~/lib/methods/enterpriseModules', () => ({
	setEnterpriseModules: jest.fn()
}));

jest.mock('~/lib/methods/checkSupportedVersions', () => ({
	checkSupportedVersions: jest.fn(() => Promise.resolve({ status: 'supported' }))
}));

jest.mock('~/lib/services/connect', () => ({
	connect: jest.fn(() => Promise.resolve()),
	disconnect: jest.fn(),
	getLoginServices: jest.fn(),
	getWebsocketInfo: jest.fn(() => Promise.resolve({ success: true }))
}));

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		current: { client: { host: '' } }
	}
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	...jest.requireActual('~/lib/methods/helpers/log'),
	__esModule: true,
	default: jest.fn(),
	logServerVersion: jest.fn()
}));

import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import selectServerRoot from '../selectServer';
import { selectServerCancel, selectServerRequest, serverRequest } from '~/actions/server';
import { connectSuccess } from '~/actions/connect';
import { loginRequest, loginSuccess, setUser } from '~/actions/login';
import { appStart } from '~/actions/app';
import { RootEnum } from '~/definitions/redux/TRootEnum';
import { SERVER } from '~/actions/actionsTypes';
import UserPreferences from '~/lib/methods/userPreferences';
import { applyBasicAuth } from '~/lib/methods/serverBasicAuth';
import { CURRENT_SERVER, TOKEN_KEY, getBasicAuthKey, getUserTokenKey } from '~/lib/constants/keys';
import { getLoggedUserById } from '~/lib/database/services/LoggedUser';
import { getServerInfo } from '~/lib/methods/getServerInfo';
import { getLoginSettings } from '~/lib/methods/getSettings';
import { connect, getLoginServices } from '~/lib/services/connect';
import sdk from '~/lib/services/sdk';
import { getServerById } from '~/lib/database/services/Server';
import { applyServerCertificate } from '~/lib/methods/helpers/sslPinning';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';
import type { RecordingStore } from '~/lib/testUtils/sagaStore';

const OLD_SERVER = 'https://old.rocket.chat';
const SERVER_URL = 'https://new.rocket.chat';
const USER_ID = 'user-new';
const TOKEN = 'token-new';
const OLD_USER_ID = 'user-old';

const keysToClear = [
	`${TOKEN_KEY}-${SERVER_URL}`,
	getUserTokenKey(SERVER_URL, USER_ID),
	`${TOKEN_KEY}-${OLD_SERVER}`,
	getUserTokenKey(OLD_SERVER, OLD_USER_ID),
	getBasicAuthKey(SERVER_URL),
	getBasicAuthKey(OLD_SERVER),
	CURRENT_SERVER
];

const storeActiveBasicAuth = (server: string, credentials: string) => {
	UserPreferences.setString(getBasicAuthKey(server), credentials);
	applyBasicAuth(server);
};

const activeAuthorization = () => (RocketChatSettings.customHeaders as { Authorization?: string }).Authorization;

const setActiveHost = (host?: string) => {
	(sdk as { host?: string }).host = host;
};

const setupStore = (): RecordingStore => createRecordingStore(selectServerRoot);

afterEach(cancelSagaTasks);

beforeEach(() => {
	jest.clearAllMocks();
	keysToClear.forEach(key => UserPreferences.removeItem(key));
	UserPreferences.setString(CURRENT_SERVER, OLD_SERVER);
	applyBasicAuth(SERVER_URL);
});

describe('selectServer saga — resolving the target workspace user', () => {
	it('sets the full user from the logged-user record and stamps CURRENT_SERVER', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER_URL, USER_ID), TOKEN);
		jest.mocked(getLoggedUserById).mockResolvedValue({ id: USER_ID, token: TOKEN, username: 'new' } as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().login.user).toMatchObject({ id: USER_ID, token: TOKEN });
		expect(dispatchedActions.map(action => action.type)).not.toContain(SERVER.SELECT_FAILURE);
		expect(UserPreferences.getString(CURRENT_SERVER)).toBe(SERVER_URL);
	});

	it('falls back to the token stored under the server-scoped key when there is no record', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER_URL, USER_ID), TOKEN);
		jest.mocked(getLoggedUserById).mockResolvedValue(null as any);

		const { store } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().login.user).toEqual({ id: USER_ID, token: TOKEN });
		expect(UserPreferences.getString(CURRENT_SERVER)).toBe(SERVER_URL);
	});

	it('uses the workspace-scoped token when the cached record holds another workspace token', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER_URL, USER_ID), TOKEN);
		jest.mocked(getLoggedUserById).mockResolvedValue({ id: USER_ID, token: 'token-other-workspace', username: 'new' } as any);

		const { store } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().login.user.token).toBe(TOKEN);
	});

	it('does not restore the cached record token when the target workspace has no scoped token', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		jest.mocked(getLoggedUserById).mockResolvedValue({ id: USER_ID, token: 'token-other-workspace' } as any);

		const { store } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(getLoggedUserById).not.toHaveBeenCalled();
		expect(store.getState().login.user).toEqual({});
		expect(UserPreferences.getString(CURRENT_SERVER)).toBe(OLD_SERVER);
	});

	it('does not stamp CURRENT_SERVER when the target workspace has no credentials', async () => {
		const { store } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(getLoggedUserById).not.toHaveBeenCalled();
		expect(store.getState().login.user).toEqual({});
		expect(UserPreferences.getString(CURRENT_SERVER)).toBe(OLD_SERVER);
	});

	it('leaves CURRENT_SERVER on the previous workspace when the switch fails', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER_URL, USER_ID), TOKEN);
		jest.mocked(getLoggedUserById).mockRejectedValue(new Error('database unavailable'));

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(dispatchedActions.map(action => action.type)).toContain(SERVER.SELECT_FAILURE);
		expect(UserPreferences.getString(CURRENT_SERVER)).toBe(OLD_SERVER);
		expect(connect).not.toHaveBeenCalled();
	});

	it('drops the previous workspace basic-auth header when the target has none', async () => {
		storeActiveBasicAuth(OLD_SERVER, 'old-workspace-credentials');
		expect(RocketChatSettings.customHeaders).toHaveProperty('Authorization');

		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER_URL, USER_ID), TOKEN);
		jest.mocked(getLoggedUserById).mockResolvedValue({ id: USER_ID, token: TOKEN } as any);

		const { store } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(RocketChatSettings.customHeaders).not.toHaveProperty('Authorization');
	});
});

describe('selectServer saga — version and name fallback', () => {
	beforeEach(() => {
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER_URL, USER_ID), TOKEN);
		jest.mocked(getLoggedUserById).mockResolvedValue({ id: USER_ID, token: TOKEN } as any);
	});

	it('waits for the workspace certificate before connecting', async () => {
		jest.mocked(applyServerCertificate).mockImplementationOnce(() => new Promise(() => {}));
		const { store } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.4.0', false));
		await flushSagaMicrotasks();

		expect(applyServerCertificate).toHaveBeenCalledWith(SERVER_URL);
		expect(connect).not.toHaveBeenCalled();
	});

	it('reports the caller-supplied version and the default name', async () => {
		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.4.0', false));
		await flushSagaMicrotasks();

		const success = dispatchedActions.find(action => action.type === SERVER.SELECT_SUCCESS);
		expect(success).toMatchObject({ server: SERVER_URL, version: '7.4.0', name: 'Rocket.Chat' });
		expect(getServerInfo).not.toHaveBeenCalled();
	});

	it('reports a server failure and the caller-supplied version when the server info fetch throws', async () => {
		jest.mocked(getServerInfo).mockRejectedValue(new Error('offline'));

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.4.0', true));
		await flushSagaMicrotasks();

		const types = dispatchedActions.map(action => action.type);
		expect(types).toContain(SERVER.FAILURE);
		expect(types).not.toContain(SERVER.SELECT_FAILURE);

		const success = dispatchedActions.find(action => action.type === SERVER.SELECT_SUCCESS);
		expect(success).toMatchObject({ server: SERVER_URL, version: '7.4.0', name: 'Rocket.Chat' });
	});

	it('reports the stored record version when the server info fetch is unsuccessful', async () => {
		jest.mocked(getServerInfo).mockResolvedValue({ success: false } as any);
		jest.mocked(getServerById).mockResolvedValue({ version: '6.9.0', name: 'Stored A' } as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.4.0', true));
		await flushSagaMicrotasks();

		const success = dispatchedActions.find(action => action.type === SERVER.SELECT_SUCCESS);
		expect(success).toMatchObject({ server: SERVER_URL, version: '6.9.0', name: 'Stored A' });
	});
});

describe('selectServer saga — user-facing root after a failed switch', () => {
	beforeEach(() => {
		UserPreferences.setString(`${TOKEN_KEY}-${SERVER_URL}`, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER_URL, USER_ID), TOKEN);
		jest.mocked(getLoggedUserById).mockRejectedValue(new Error('database unavailable'));
	});

	it('lands on ROOT_OUTSIDE when the switch fails during boot, before any root is set', async () => {
		const { store } = setupStore();
		expect(store.getState().app.root).toBeUndefined();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().app.root).toBe(RootEnum.ROOT_OUTSIDE);
	});

	it('lands on ROOT_OUTSIDE when the switch fails while the app is on the loading root', async () => {
		const { store } = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_LOADING }));
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().app.root).toBe(RootEnum.ROOT_OUTSIDE);
	});

	it('lands on ROOT_OUTSIDE when the switch fails while the share sheet is on its loading root', async () => {
		const { store } = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_LOADING_SHARE_EXTENSION }));
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().app.root).toBe(RootEnum.ROOT_OUTSIDE);
	});

	it('keeps the current root when the switch fails while the app is already inside', async () => {
		const { store } = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().app.root).toBe(RootEnum.ROOT_INSIDE);
	});

	it('keeps the current root when the switch fails while the share sheet is up', async () => {
		const { store } = setupStore();
		store.dispatch(appStart({ root: RootEnum.ROOT_SHARE_EXTENSION }));
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().app.root).toBe(RootEnum.ROOT_SHARE_EXTENSION);
	});
});

describe('selectServer saga — requesting a new workspace', () => {
	const REQUESTED_HOST = 'https://attacker.example';
	const sharedAuthorizationDuringProbe: Array<string | null> = [];

	beforeEach(() => {
		sharedAuthorizationDuringProbe.length = 0;
		const recordGlobalAuthorization = async () => {
			sharedAuthorizationDuringProbe.push(activeAuthorization() ?? null);
		};
		jest.mocked(getServerInfo).mockResolvedValue({ success: true, version: '7.0.0' } as any);
		jest
			.mocked(getServerById)
			.mockResolvedValue({ version: '7.0.0', update: async (apply: (r: object) => void) => apply({}) } as any);
		jest.mocked(getLoginServices).mockImplementation(recordGlobalAuthorization);
		jest.mocked(getLoginSettings).mockImplementation(recordGlobalAuthorization);
	});

	afterEach(() => {
		UserPreferences.removeItem(getBasicAuthKey(REQUESTED_HOST));
		UserPreferences.removeItem(getBasicAuthKey(OLD_SERVER));
		setActiveHost(undefined);
		jest.mocked(getServerInfo).mockReset();
		jest.mocked(getServerById).mockReset();
		jest.mocked(getLoginServices).mockReset();
		jest.mocked(getLoginSettings).mockReset();
	});

	it('keeps the active workspace basic auth on the shared headers while probing a new host', async () => {
		storeActiveBasicAuth(OLD_SERVER, 'old-workspace-credentials');

		const { store } = setupStore();
		store.dispatch(serverRequest(REQUESTED_HOST));
		await flushSagaMicrotasks();

		expect(sharedAuthorizationDuringProbe).toEqual(['Basic old-workspace-credentials', 'Basic old-workspace-credentials']);
	});

	it('keeps the requested host credentials off the shared headers even when it has its own stored basic auth', async () => {
		UserPreferences.setString(getBasicAuthKey(REQUESTED_HOST), 'requested-host-credentials');

		const { store } = setupStore();
		store.dispatch(serverRequest(REQUESTED_HOST));
		await flushSagaMicrotasks();

		expect(sharedAuthorizationDuringProbe).toEqual([null, null]);
	});

	it('fails the request when the host never answers the probe', async () => {
		jest.useFakeTimers();
		try {
			jest.mocked(getServerInfo).mockImplementationOnce(() => new Promise(() => {}));

			const { store, dispatchedActions } = setupStore();
			store.dispatch(serverRequest(REQUESTED_HOST));
			await flushSagaMicrotasks();
			expect(dispatchedActions.map(action => action.type)).not.toContain(SERVER.FAILURE);

			await jest.advanceTimersByTimeAsync(30000);

			expect(dispatchedActions.map(action => action.type)).toContain(SERVER.FAILURE);
			expect(store.getState().server.connecting).toBe(false);
			expect(store.getState().server.failureMessage).toBe('Connection timed out. Check the workspace URL and try again.');
		} finally {
			jest.useRealTimers();
		}
	});

	it('aborts the in-flight login settings request when the probe times out', async () => {
		jest.useFakeTimers();
		try {
			let probeSignal: AbortSignal | undefined;
			jest.mocked(getLoginSettings).mockImplementationOnce(({ signal }) => {
				probeSignal = signal;
				return new Promise(() => {});
			});

			const { store } = setupStore();
			store.dispatch(serverRequest(REQUESTED_HOST));
			await flushSagaMicrotasks();
			expect(probeSignal?.aborted).toBe(false);

			await jest.advanceTimersByTimeAsync(30000);

			expect(probeSignal?.aborted).toBe(true);
		} finally {
			jest.useRealTimers();
		}
	});

	it('aborts the in-flight server info request when the probe times out', async () => {
		jest.useFakeTimers();
		try {
			let probeSignal: AbortSignal | undefined;
			jest.mocked(getServerInfo).mockImplementationOnce((_server, signal) => {
				probeSignal = signal;
				return new Promise(() => {});
			});

			const { store } = setupStore();
			store.dispatch(serverRequest(REQUESTED_HOST));
			await flushSagaMicrotasks();
			expect(probeSignal?.aborted).toBe(false);

			await jest.advanceTimersByTimeAsync(30000);

			expect(probeSignal?.aborted).toBe(true);
		} finally {
			jest.useRealTimers();
		}
	});

	it('leaves the active workspace basic auth in place when the requested host cannot be reached', async () => {
		storeActiveBasicAuth(OLD_SERVER, 'old-workspace-credentials');
		setActiveHost(OLD_SERVER);
		jest.mocked(getServerInfo).mockResolvedValue({ success: false } as any);

		const { store } = setupStore();
		store.dispatch(serverRequest(REQUESTED_HOST));
		await flushSagaMicrotasks();

		expect(activeAuthorization()).toBe('Basic old-workspace-credentials');
	});

	it('waits for the requested host certificate before probing it', async () => {
		jest.mocked(applyServerCertificate).mockImplementationOnce(() => new Promise(() => {}));
		const { store } = setupStore();
		store.dispatch(serverRequest(REQUESTED_HOST));
		await flushSagaMicrotasks();

		expect(applyServerCertificate).toHaveBeenCalledWith(REQUESTED_HOST);
		expect(getServerInfo).not.toHaveBeenCalled();
	});

	it('connects to the requested host with its own basic auth after a successful probe', async () => {
		UserPreferences.setString(getBasicAuthKey(OLD_SERVER), 'old-workspace-credentials');
		UserPreferences.setString(getBasicAuthKey(REQUESTED_HOST), 'requested-host-credentials');
		storeActiveBasicAuth(OLD_SERVER, 'old-workspace-credentials');
		setActiveHost(OLD_SERVER);
		let authorizationAtConnect: string | null = null;
		jest.mocked(connect).mockImplementationOnce(async () => {
			authorizationAtConnect = activeAuthorization() ?? null;
		});

		const { store } = setupStore();
		store.dispatch(serverRequest(REQUESTED_HOST));
		await flushSagaMicrotasks();

		expect(authorizationAtConnect).toBe('Basic requested-host-credentials');
	});
});

describe('selectServer saga — selecting the connected workspace', () => {
	beforeEach(() => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
	});

	it('reconnects and opens the workspace screen when the connected workspace has no stored login', async () => {
		setActiveHost(SERVER_URL);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(SERVER_URL, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(connect).toHaveBeenCalledWith({ server: SERVER_URL });
		expect(dispatchedActions).toContainEqual(appStart({ root: RootEnum.ROOT_OUTSIDE }));
		expect(dispatchedActions).not.toContainEqual(appStart({ root: RootEnum.ROOT_INSIDE }));
	});

	it('applies the stored basic auth when the connected workspace is selected again', async () => {
		storeActiveBasicAuth(OLD_SERVER, 'old-workspace-credentials');
		UserPreferences.setString(getBasicAuthKey(OLD_SERVER), 'new-workspace-credentials');
		setActiveHost(OLD_SERVER);

		const { store } = setupStore();
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(activeAuthorization()).toBe('Basic new-workspace-credentials');
	});

	it('applies the connected workspace certificate when it is selected again', async () => {
		setActiveHost(OLD_SERVER);

		const { store } = setupStore();
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(applyServerCertificate).toHaveBeenCalledWith(OLD_SERVER);
	});

	it('populates login.user and cancels selection without reconnecting when the connected workspace is selected again', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockResolvedValue({ id: OLD_USER_ID, username: 'old-user' } as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(dispatchedActions).toContainEqual(
			setUser(
				expect.objectContaining({
					token: 'token-old'
				}) as any
			)
		);
		expect(connect).not.toHaveBeenCalled();
		expect(dispatchedActions).toContainEqual(selectServerCancel());
	});

	it('falls back to id and token when getLoggedUserById throws in the short-circuit branch', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockRejectedValueOnce(new Error('DB read failure'));

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(dispatchedActions).toContainEqual(setUser({ id: OLD_USER_ID, token: 'token-old' }));
		expect(dispatchedActions.map(action => action.type)).not.toContain(SERVER.SELECT_FAILURE);
		expect(dispatchedActions.map(action => action.type)).not.toContain(SERVER.FAILURE);
		expect(connect).not.toHaveBeenCalled();
		expect(dispatchedActions).toContainEqual(selectServerCancel());
	});

	it('falls back to id and token when getLoggedUserById returns null in the short-circuit branch', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockResolvedValueOnce(null as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(dispatchedActions).toContainEqual(setUser({ id: OLD_USER_ID, token: 'token-old' }));
		expect(connect).not.toHaveBeenCalled();
		expect(dispatchedActions).toContainEqual(selectServerCancel());
	});

	it('dispatches resume loginRequest after hydrating user when socket is already connected and not authenticated', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockResolvedValueOnce({ id: OLD_USER_ID, username: 'old-user' } as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(connectSuccess());
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		const expectedResume = loginRequest({ resume: 'token-old' }, false);
		expect(dispatchedActions).toContainEqual(
			setUser(
				expect.objectContaining({
					id: OLD_USER_ID,
					token: 'token-old'
				}) as any
			)
		);
		expect(dispatchedActions).toContainEqual(expectedResume);
		expect(dispatchedActions).toContainEqual(selectServerCancel());
		expect(connect).not.toHaveBeenCalled();
		expect(store.getState().login.isAuthenticated).toBe(false);

		const setUserIndex = dispatchedActions.findIndex(a => a.type === setUser({}).type);
		const loginRequestIndex = dispatchedActions.findIndex(a => a.type === expectedResume.type);
		const cancelIndex = dispatchedActions.findIndex(a => a.type === selectServerCancel().type);
		expect(loginRequestIndex).toBeGreaterThan(setUserIndex);
		expect(cancelIndex).toBeGreaterThan(loginRequestIndex);
	});

	it('does not dispatch resume loginRequest in the short-circuit branch when already authenticated', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockResolvedValueOnce({ id: OLD_USER_ID, username: 'old-user' } as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(connectSuccess());
		store.dispatch(loginSuccess({ id: OLD_USER_ID }));
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(dispatchedActions).toContainEqual(
			setUser(
				expect.objectContaining({
					id: OLD_USER_ID,
					token: 'token-old'
				}) as any
			)
		);
		expect(dispatchedActions).not.toContainEqual(loginRequest({ resume: 'token-old' }, false));
		expect(dispatchedActions).toContainEqual(selectServerCancel());
	});

	it('does not dispatch a second resume loginRequest while a login is already in flight', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockResolvedValueOnce({ id: OLD_USER_ID, username: 'old-user' } as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(connectSuccess());
		store.dispatch(loginRequest({ resume: 'token-old' }, false));
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		const resumeRequests = dispatchedActions.filter(action => action.type === loginRequest({ resume: 'token-old' }, false).type);
		expect(resumeRequests).toHaveLength(1);
		expect(dispatchedActions).toContainEqual(selectServerCancel());
	});

	it('preserves newer Redux user fields when the connected workspace is selected again', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockResolvedValueOnce({ id: OLD_USER_ID, username: 'old-user', status: 'online' } as any);

		const { store } = setupStore();
		store.dispatch(setUser({ id: OLD_USER_ID, token: 'token-old', status: 'busy' }));
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(store.getState().login.user).toMatchObject({
			id: OLD_USER_ID,
			token: 'token-old',
			username: 'old-user',
			status: 'busy'
		});
	});

	it('does not dispatch resume loginRequest in the short-circuit branch when socket is not connected', async () => {
		UserPreferences.setString(`${TOKEN_KEY}-${OLD_SERVER}`, OLD_USER_ID);
		UserPreferences.setString(getUserTokenKey(OLD_SERVER, OLD_USER_ID), 'token-old');
		setActiveHost(OLD_SERVER);
		jest.mocked(getLoggedUserById).mockResolvedValueOnce({ id: OLD_USER_ID, username: 'old-user' } as any);

		const { store, dispatchedActions } = setupStore();
		store.dispatch(selectServerRequest(OLD_SERVER, '7.0.0', false));
		await flushSagaMicrotasks();

		expect(dispatchedActions).toContainEqual(
			setUser(
				expect.objectContaining({
					id: OLD_USER_ID,
					token: 'token-old'
				}) as any
			)
		);
		expect(dispatchedActions).not.toContainEqual(loginRequest({ resume: 'token-old' }, false));
		expect(dispatchedActions).toContainEqual(selectServerCancel());
	});
});
