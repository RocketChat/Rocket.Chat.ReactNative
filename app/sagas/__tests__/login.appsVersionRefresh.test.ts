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
		subscribe: jest.fn(() => Promise.resolve())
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
			write: jest.fn((block: () => Promise<void>) => Promise.resolve(block()))
		}
	}
}));

const mockGetAppActionButtons = jest.fn(() => Promise.resolve([]));
jest.mock('~/lib/services/appsApiFetch', () => ({
	AppsApiError: class extends Error {},
	getAppActionButtons: () => mockGetAppActionButtons(),
	getAppsLanguages: () => Promise.resolve({ apps: [] })
}));

import loginRoot from '../login';
import { loginSuccess } from '~/actions/login';
import { selectServerCancel, selectServerRequest, selectServerSuccess } from '~/actions/server';
import { useAppsStore } from '~/lib/apps/appsStore';
import { initStore } from '~/lib/store/auxStore';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';

afterEach(cancelSagaTasks);

const SERVER = 'https://upgraded.rocket.chat';
const USER = { id: 'user-id', token: 'token', username: 'user' };

const resumeWithCachedVersion = async (cachedVersion: string) => {
	const { store } = createRecordingStore(loginRoot);
	initStore(store);
	store.dispatch(selectServerRequest(SERVER, cachedVersion));
	store.dispatch(loginSuccess(USER));
	await flushSagaMicrotasks();
	return store;
};

describe('login saga — action buttons after the server version refresh', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		useAppsStore.getState().reset();
	});

	it('fetches the buttons once the refreshed version supports them', async () => {
		const store = await resumeWithCachedVersion('4.2.4');
		expect(mockGetAppActionButtons).not.toHaveBeenCalled();

		store.dispatch(selectServerSuccess({ server: SERVER, version: '4.3.0', name: 'Upgraded' }));
		await flushSagaMicrotasks();

		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);
	});

	it('keeps skipping when the refreshed version still has no buttons route', async () => {
		const store = await resumeWithCachedVersion('3.11.6');

		store.dispatch(selectServerSuccess({ server: SERVER, version: '3.11.6', name: 'Old' }));
		await flushSagaMicrotasks();

		expect(mockGetAppActionButtons).not.toHaveBeenCalled();
	});

	it('does not fetch again when the login already fetched them', async () => {
		const store = await resumeWithCachedVersion('8.9.0');
		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);

		store.dispatch(selectServerSuccess({ server: SERVER, version: '8.9.0', name: 'Current' }));
		await flushSagaMicrotasks();

		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);
	});

	it('fetches the buttons when reselecting the connected workspace reports a supported version', async () => {
		const store = await resumeWithCachedVersion('4.2.4');

		store.dispatch(selectServerRequest(SERVER, '4.3.0', false));
		store.dispatch(selectServerCancel());
		await flushSagaMicrotasks();

		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);
	});
});
