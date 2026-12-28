jest.mock('~/lib/methods/getPermissions', () => ({
	getPermissions: jest.fn()
}));

jest.mock('~/lib/methods/enterpriseModules', () => ({
	getEnterpriseModules: jest.fn(),
	isOmnichannelModuleAvailable: jest.fn(() => false),
	isOmnichannelStatusAvailable: jest.fn(() => false),
	isVoipModuleAvailable: jest.fn(() => false)
}));

jest.mock('~/lib/methods/getCustomEmojis', () => ({
	getCustomEmojis: jest.fn()
}));

jest.mock('~/lib/methods/getRoles', () => ({
	getRoles: jest.fn()
}));

jest.mock('~/lib/methods/getSlashCommands', () => ({
	getSlashCommands: jest.fn()
}));

jest.mock('~/lib/methods/getSettings', () => ({
	subscribeSettings: jest.fn()
}));

jest.mock('~/lib/methods/getUsersPresence', () => ({
	getUserPresence: jest.fn(),
	refreshDmUsersPresence: jest.fn(),
	subscribeUsersPresence: jest.fn()
}));

jest.mock('~/lib/services/restApi', () => ({
	getUsersRoles: jest.fn(() => []),
	registerPushToken: jest.fn(),
	saveUserProfile: jest.fn(),
	setUserPresenceAway: jest.fn()
}));

jest.mock('~/lib/services/connect', () => ({
	disconnect: jest.fn(),
	login: jest.fn(),
	loginWithPassword: jest.fn()
}));

jest.mock('~/lib/methods/logout', () => ({
	logout: jest.fn(),
	removeServerData: jest.fn(),
	removeServerDatabase: jest.fn()
}));

jest.mock('~/lib/services/voip/MediaSessionInstance', () => ({
	mediaSessionInstance: { init: jest.fn(), reset: jest.fn() }
}));

jest.mock('~/lib/services/voip/MediaSessionStore', () => ({
	mediaSessionStore: { getCurrentInstance: jest.fn(() => null) }
}));

jest.mock('~/lib/services/voip/isInActiveVoipCall', () => ({
	isInActiveVoipCall: jest.fn(() => false)
}));

jest.mock('~/lib/methods/helpers/localAuthentication', () => ({
	localAuthenticate: jest.fn()
}));

jest.mock('~/lib/methods/helpers/info', () => ({
	showErrorAlert: jest.fn()
}));

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		current: { client: { host: '' } },
		subscribe: jest.fn()
	}
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	...jest.requireActual('~/lib/methods/helpers/log'),
	__esModule: true,
	default: jest.fn()
}));

const mockServersQuery = { query: jest.fn(() => ({ fetch: jest.fn() })) };

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: { get: jest.fn() },
		servers: {
			get: jest.fn(() => mockServersQuery),
			write: jest.fn(async (block: () => Promise<void>) => block())
		}
	}
}));

import loginRoot from '../login';
import { loginRequest, logout } from '~/actions/login';
import { selectServerRequest, selectServerSuccess } from '~/actions/server';
import { LOGIN, LOGOUT } from '~/actions/actionsTypes';
import { login } from '~/lib/services/connect';
import { type ILoggedUser } from '~/definitions/ILoggedUser';
import UserPreferences from '~/lib/methods/userPreferences';
import { TOKEN_KEY } from '~/lib/constants/keys';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';

afterEach(cancelSagaTasks);

const LOGGED_OUT_SERVER = 'https://logged-out.rocket.chat';
const OTHER_SERVER = 'https://other.rocket.chat';

const setRemainingServers = (servers: { id: string }[]): void => {
	mockServersQuery.query.mockReturnValue({ fetch: jest.fn(() => Promise.resolve(servers)) });
};

const runForcedLogout = async (): Promise<string | null> => {
	const { store } = createRecordingStore(loginRoot);
	store.dispatch(selectServerSuccess({ server: LOGGED_OUT_SERVER, version: '7.0.0', name: 'Logged out' }));
	store.dispatch(logout(true, 'Logged_out_by_server'));
	await flushSagaMicrotasks();
	return store.getState().server.previousServer;
};

describe('login saga — a logout forced by the server', () => {
	beforeEach(() => {
		UserPreferences.removeItem(`${TOKEN_KEY}-${OTHER_SERVER}`);
		jest.clearAllMocks();
	});

	it('points previousServer at another logged in workspace, so the user can leave NewServerView', async () => {
		setRemainingServers([{ id: OTHER_SERVER }]);
		UserPreferences.setString(`${TOKEN_KEY}-${OTHER_SERVER}`, 'user-id');

		expect(await runForcedLogout()).toBe(OTHER_SERVER);
	});

	it('leaves previousServer unset when no other workspace is logged in', async () => {
		setRemainingServers([{ id: OTHER_SERVER }]);

		expect(await runForcedLogout()).toBeNull();
	});
});

describe('login saga — a rejected resume login', () => {
	const SESSION_EXPIRED = { data: { message: 'Your session has expired' } };

	const rejectResumeAfterSwitchingTo = async (nextServer: string | null) => {
		let rejectLogin: (error: unknown) => void = () => {};
		jest.mocked(login).mockImplementationOnce(
			() =>
				new Promise((_, reject) => {
					rejectLogin = reject;
				})
		);
		const { store, dispatchedActions } = createRecordingStore(loginRoot);
		store.dispatch(selectServerSuccess({ server: LOGGED_OUT_SERVER, version: '7.0.0', name: 'Logged out' }));
		store.dispatch(loginRequest({ resume: 'token' }, false));
		await flushSagaMicrotasks();
		if (nextServer) {
			store.dispatch(selectServerSuccess({ server: nextServer, version: '7.0.0', name: 'Other' }));
		}
		dispatchedActions.length = 0;
		rejectLogin(SESSION_EXPIRED);
		await flushSagaMicrotasks();
		return dispatchedActions.map(action => action.type);
	};

	beforeEach(() => {
		jest.clearAllMocks();
		setRemainingServers([]);
	});

	const resolveResumeAfterSwitchingTo = async (nextServer: string | null) => {
		let resolveLogin: (user: ILoggedUser) => void = () => {};
		jest.mocked(login).mockImplementationOnce(
			() =>
				new Promise(resolve => {
					resolveLogin = resolve;
				})
		);
		const { store, dispatchedActions } = createRecordingStore(loginRoot);
		store.dispatch(selectServerSuccess({ server: LOGGED_OUT_SERVER, version: '7.0.0', name: 'Logged out' }));
		store.dispatch(loginRequest({ resume: 'token' }, false));
		await flushSagaMicrotasks();
		if (nextServer) {
			store.dispatch(selectServerRequest(nextServer, '7.0.0'));
		}
		dispatchedActions.length = 0;
		resolveLogin({ id: 'user-1', username: 'user', token: 'token' } as ILoggedUser);
		await flushSagaMicrotasks();
		return { loginSucceeded: dispatchedActions.some(action => action.type === LOGIN.SUCCESS), store };
	};

	it('does not sign the newly selected workspace in when the login that answers belongs to the previous one', async () => {
		const { loginSucceeded, store } = await resolveResumeAfterSwitchingTo(OTHER_SERVER);
		expect(loginSucceeded).toBe(false);
		expect(store.getState().login.isAuthenticated).toBe(false);
	});

	it('signs the workspace in when the login answers while it is still selected', async () => {
		const { loginSucceeded } = await resolveResumeAfterSwitchingTo(null);
		expect(loginSucceeded).toBe(true);
	});

	it('does not log out the newly selected workspace when the rejection belongs to the previous one', async () => {
		expect(await rejectResumeAfterSwitchingTo(OTHER_SERVER)).not.toContain(LOGOUT);
	});

	it('still logs out the workspace that was rejected when it is still selected', async () => {
		expect(await rejectResumeAfterSwitchingTo(null)).toContain(LOGOUT);
	});
});
