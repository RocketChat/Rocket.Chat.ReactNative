import type * as SdkIntegration from '~/lib/testUtils/sdkIntegration';

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		servers: {
			get: jest.fn(),
			write: jest.fn((block: () => unknown) => Promise.resolve(block())),
			batch: jest.fn()
		}
	},
	getDatabase: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	...jest.requireActual('~/lib/methods/helpers/log'),
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/lib/notifications', () => ({
	getDeviceToken: jest.fn(() => '')
}));

jest.mock('~/lib/services/connect', () => ({
	disconnect: jest.fn()
}));

jest.mock('~/lib/services/restApi', () => ({
	forgetRegisteredPushToken: jest.fn(),
	removePushToken: jest.fn()
}));

jest.mock('~/lib/methods/helpers/sslPinning', () => ({
	clearRemovedWorkspaceCertificate: jest.fn()
}));

const mockSdkLogout = jest.fn();

const mockWorkspaceClient = {
	login: jest.fn(),
	del: jest.fn(),
	logout: jest.fn(),
	disconnect: jest.fn(() => Promise.resolve())
};

jest.mock('@rocket.chat/sdk', () => ({
	Rocketchat: jest.fn(() => mockWorkspaceClient),
	settings: {}
}));

jest.mock('~/lib/services/sdk', () => {
	const { makeSdkMock } = jest.requireActual<typeof SdkIntegration>('~/lib/testUtils/sdkIntegration');
	return { __esModule: true, default: makeSdkMock({ logout: () => mockSdkLogout() }) };
});

import { default as CookieManager } from '@react-native-cookies/cookies';

import { logout, removeServer, removeServerData } from '../logout';
import { clearRemovedWorkspaceCertificate } from '~/lib/methods/helpers/sslPinning';
import { useConferenceCallStore } from '~/lib/services/conference/useConferenceCallStore';
import sdk from '~/lib/services/sdk';
import { disconnect } from '~/lib/services/connect';
import { forgetRegisteredPushToken } from '~/lib/services/restApi';
import database from '~/lib/database';
import UserPreferences from '~/lib/methods/userPreferences';
import {
	CERTIFICATE_KEY,
	CURRENT_SERVER,
	E2E_PRIVATE_KEY,
	E2E_PUBLIC_KEY,
	E2E_RANDOM_PASSWORD_KEY,
	TOKEN_KEY,
	getBasicAuthKey,
	getUserTokenKey
} from '~/lib/constants/keys';

const mockSdk = sdk as unknown as SdkIntegration.IMockSdk;

const SERVER = 'https://a.rocket.chat';
const OTHER_SERVER = 'https://b.rocket.chat';
const USER_ID = 'user-a';
const OTHER_USER_ID = 'user-b';
const RESUME_TOKEN = 'resume-token-a';

const tokenKey = (suffix: string): string => `${TOKEN_KEY}-${suffix}`;
const certificateKey = (server: string): string => `${CERTIFICATE_KEY}-${server}`;

const serverKeys = (server: string): string[] => [
	getBasicAuthKey(server),
	`${server}-${E2E_PUBLIC_KEY}`,
	`${server}-${E2E_PRIVATE_KEY}`,
	`${server}-${E2E_RANDOM_PASSWORD_KEY}`
];

const keysToClear = [
	...serverKeys(SERVER),
	...serverKeys(OTHER_SERVER),
	tokenKey(SERVER),
	tokenKey(OTHER_SERVER),
	tokenKey(USER_ID),
	tokenKey(OTHER_USER_ID),
	certificateKey(SERVER),
	getUserTokenKey(SERVER, USER_ID),
	CURRENT_SERVER
];

function seedServer(server: string, userId?: string): void {
	if (userId) {
		UserPreferences.setString(tokenKey(server), userId);
		UserPreferences.setString(tokenKey(userId), `token-${userId}`);
	}
	serverKeys(server).forEach(key => UserPreferences.setString(key, `value-for-${key}`));
}

function mockDestroyableServerRecord(): void {
	const serverRecord = { prepareDestroyPermanently: jest.fn(() => ({})) };
	jest.mocked(database.servers.get).mockReturnValue({ find: jest.fn(() => Promise.resolve(serverRecord)) } as any);
}

describe('removeServerData', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		keysToClear.forEach(key => UserPreferences.removeItem(key));
		mockDestroyableServerRecord();
	});

	it('clears every per-server key for the removed server', async () => {
		seedServer(SERVER, USER_ID);

		await removeServerData({ server: SERVER });

		expect(UserPreferences.getString(tokenKey(SERVER))).toBeNull();
		expect(UserPreferences.getString(tokenKey(USER_ID))).toBeNull();
		serverKeys(SERVER).forEach(key => expect(UserPreferences.getString(key)).toBeNull());
	});

	it('leaves another workspace keys untouched', async () => {
		seedServer(SERVER, USER_ID);
		seedServer(OTHER_SERVER, OTHER_USER_ID);

		await removeServerData({ server: SERVER });

		expect(UserPreferences.getString(tokenKey(OTHER_SERVER))).toBe(OTHER_USER_ID);
		expect(UserPreferences.getString(tokenKey(OTHER_USER_ID))).toBe(`token-${OTHER_USER_ID}`);
		serverKeys(OTHER_SERVER).forEach(key => expect(UserPreferences.getString(key)).toBe(`value-for-${key}`));
	});

	it('leaves CURRENT_SERVER in place', async () => {
		seedServer(SERVER, USER_ID);
		UserPreferences.setString(CURRENT_SERVER, SERVER);

		await removeServerData({ server: SERVER });

		expect(UserPreferences.getString(CURRENT_SERVER)).toBe(SERVER);
	});

	it('keeps the pinned certificate so the user does not have to re-enter its password', async () => {
		seedServer(SERVER, USER_ID);
		UserPreferences.setString(certificateKey(SERVER), 'client-certificate');

		await removeServerData({ server: SERVER });

		expect(UserPreferences.getString(certificateKey(SERVER))).toBe('client-certificate');
	});

	it('forgets the push token registration of the removed server', async () => {
		await removeServerData({ server: SERVER });

		expect(forgetRegisteredPushToken).toHaveBeenCalledWith(SERVER);
	});

	it('skips the user token key when the server has no stored userId', async () => {
		seedServer(SERVER);
		UserPreferences.setString(tokenKey(USER_ID), `token-${USER_ID}`);

		await removeServerData({ server: SERVER });

		expect(UserPreferences.getString(tokenKey(USER_ID))).toBe(`token-${USER_ID}`);
		serverKeys(SERVER).forEach(key => expect(UserPreferences.getString(key)).toBeNull());
	});
});

describe('removeServer', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		keysToClear.forEach(key => UserPreferences.removeItem(key));
		mockDestroyableServerRecord();
	});

	it('removes the server certificate after deleting the server record', async () => {
		await removeServer({ server: SERVER });

		expect(clearRemovedWorkspaceCertificate).toHaveBeenCalledWith(SERVER);
		expect(jest.mocked(database.servers.batch).mock.invocationCallOrder[0]).toBeLessThan(
			jest.mocked(clearRemovedWorkspaceCertificate).mock.invocationCallOrder[0]
		);
	});

	it('closes the socket it opened to log out of the removed workspace', async () => {
		seedServer(SERVER, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER, USER_ID), RESUME_TOKEN);

		await removeServer({ server: SERVER });

		expect(mockWorkspaceClient.login).toHaveBeenCalledWith({ resume: RESUME_TOKEN });
		expect(mockWorkspaceClient.logout).toHaveBeenCalled();
		expect(mockWorkspaceClient.disconnect).toHaveBeenCalledTimes(1);
	});

	it('closes the socket when the login to the removed workspace fails', async () => {
		seedServer(SERVER, USER_ID);
		UserPreferences.setString(getUserTokenKey(SERVER, USER_ID), RESUME_TOKEN);
		mockWorkspaceClient.login.mockRejectedValueOnce(new Error('invalid token'));

		await removeServer({ server: SERVER });

		expect(mockWorkspaceClient.logout).not.toHaveBeenCalled();
		expect(mockWorkspaceClient.disconnect).toHaveBeenCalledTimes(1);
	});
});

describe('logout', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		keysToClear.forEach(key => UserPreferences.removeItem(key));
		mockDestroyableServerRecord();
		mockSdk.setClient(null);
	});

	it('skips the server-side logout when there is no client', async () => {
		seedServer(SERVER, USER_ID);

		await logout({ server: SERVER });

		expect(mockSdkLogout).not.toHaveBeenCalled();
		expect(disconnect).not.toHaveBeenCalled();
	});

	it('clears the local logout state when there is no client', async () => {
		seedServer(SERVER, USER_ID);
		UserPreferences.setString(CURRENT_SERVER, SERVER);

		await logout({ server: SERVER });

		expect(UserPreferences.getString(CURRENT_SERVER)).toBeNull();
		expect(UserPreferences.getString(tokenKey(SERVER))).toBeNull();
		serverKeys(SERVER).forEach(key => expect(UserPreferences.getString(key)).toBeNull());
	});

	it('calls the server-side logout when a client exists', async () => {
		seedServer(SERVER, USER_ID);
		mockSdk.setClient({ host: SERVER });

		await logout({ server: SERVER });

		expect(mockSdkLogout).toHaveBeenCalled();
		expect(disconnect).toHaveBeenCalled();
	});

	it('drops an ongoing conference call so it cannot outlive the session', async () => {
		seedServer(SERVER, USER_ID);
		useConferenceCallStore.getState().open({ callId: 'call1', url: `${SERVER}/conference/call1` });

		await logout({ server: SERVER });

		expect(useConferenceCallStore.getState().callId).toBeUndefined();
		expect(useConferenceCallStore.getState().expanded).toBe(false);
	});

	it('expires the cookies the conference webview was seeded with', async () => {
		seedServer(SERVER, USER_ID);

		await logout({ server: SERVER });

		const written = (CookieManager.setFromResponse as jest.Mock).mock.calls;
		expect(written.map(([, cookie]) => cookie)).toEqual([
			expect.stringContaining('rc_uid=;'),
			expect.stringContaining('rc_token=;')
		]);
		written.forEach(([url]) => expect(url).toEqual(SERVER));
	});
});
