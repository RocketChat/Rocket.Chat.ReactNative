import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { getLoginSettings, getSettings } from '../getSettings';
import { headers } from '~/lib/methods/helpers/fetch';
import UserPreferences from '~/lib/methods/userPreferences';
import { getBasicAuthKey } from '~/lib/constants/keys';
import log from '~/lib/methods/helpers/log';
import database from '~/lib/database';
import { store } from '~/lib/store/auxStore';
import { setPresenceCap } from '~/lib/methods/getUsersPresence';
import { SETTINGS } from '~/actions/actionsTypes';
import { mockGlobalFetch } from '~/lib/testUtils/mockGlobalFetch';

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: { active: { get: jest.fn() }, servers: { get: jest.fn(), write: jest.fn() } }
}));

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {}
}));

jest.mock('~/lib/methods/getUsersPresence', () => ({
	setPresenceCap: jest.fn()
}));

jest.mock('~/lib/store/auxStore', () => ({
	store: { dispatch: jest.fn(), getState: jest.fn(() => ({ server: { server: 'https://settings.example', version: '7.0.0' } })) }
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

const PROBED_SERVER = 'https://probed.example';
const SERVER = 'https://settings.example';

beforeEach(() => {
	UserPreferences.removeItem(getBasicAuthKey(PROBED_SERVER));
	UserPreferences.removeItem(getBasicAuthKey(SERVER));
});

afterEach(() => {
	UserPreferences.removeItem(getBasicAuthKey(PROBED_SERVER));
	UserPreferences.removeItem(getBasicAuthKey(SERVER));
});

describe('getLoginSettings — per-request basic auth', () => {
	const sentToNetwork = mockGlobalFetch(() =>
		Promise.resolve({ json: () => Promise.resolve({ success: true, settings: [] }) } as Response)
	);

	beforeEach(() => {
		RocketChatSettings.customHeaders = { ...headers, Authorization: 'Basic active-workspace' };
	});

	it('sends the requested server its own stored basic auth instead of the active workspace one', async () => {
		UserPreferences.setString(getBasicAuthKey(PROBED_SERVER), 'probed-credentials');

		await getLoginSettings({ server: PROBED_SERVER, serverVersion: '7.0.0' });

		expect(sentToNetwork).toHaveBeenCalledTimes(1);
		expect(sentToNetwork.mock.calls[0][0]).toContain(`${PROBED_SERVER}/api/v1/settings.public`);
		expect(sentToNetwork.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Basic probed-credentials' });
	});

	it('sends no basic auth at all when the requested server has none stored', async () => {
		await getLoginSettings({ server: PROBED_SERVER, serverVersion: '7.0.0' });

		expect(sentToNetwork).toHaveBeenCalledTimes(1);
		expect(sentToNetwork.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
	});

	it('picks the settings URL form from the requested server version', async () => {
		await getLoginSettings({ server: PROBED_SERVER, serverVersion: '6.9.0' });

		expect(sentToNetwork.mock.calls[0][0]).toContain('query={"_id":{"$in"');
	});

	it('passes the abort signal to the request and stays silent once it is aborted', async () => {
		const controller = new AbortController();
		sentToNetwork.mockImplementationOnce(() => Promise.reject(new Error('aborted')));
		controller.abort();

		await getLoginSettings({ server: PROBED_SERVER, serverVersion: '7.0.0', signal: controller.signal });

		expect(sentToNetwork.mock.calls[0][1]).toMatchObject({ signal: controller.signal });
		expect(log).not.toHaveBeenCalled();
	});
});

describe('getSettings — per-page basic auth', () => {
	const OTHER_WORKSPACE_AUTH = 'Basic other-workspace';
	const firstPage = { success: true, settings: [{ _id: 'Site_Name' }], total: 2 };
	const failedPage = { success: false };

	const sentToNetwork = mockGlobalFetch(() => {
		const isFirstPage = sentToNetwork.mock.calls.length === 1;
		if (isFirstPage) {
			RocketChatSettings.customHeaders = { ...headers, Authorization: OTHER_WORKSPACE_AUTH };
		}
		return Promise.resolve({ json: () => Promise.resolve(isFirstPage ? firstPage : failedPage) } as Response);
	});

	beforeEach(() => {
		RocketChatSettings.customHeaders = headers;
	});

	it('keeps sending the requested server its own basic auth on later pages after another workspace takes over the shared headers', async () => {
		UserPreferences.setString(getBasicAuthKey(SERVER), 'server-credentials');

		await getSettings(SERVER);

		expect(sentToNetwork).toHaveBeenCalledTimes(2);
		expect(sentToNetwork.mock.calls[0][0]).toContain('&offset=0');
		expect(sentToNetwork.mock.calls[1][0]).toContain('&offset=1');
		sentToNetwork.mock.calls.forEach(([, options]) => {
			expect(options.headers).toMatchObject({ Authorization: 'Basic server-credentials' });
		});
	});

	it('never sends another workspace basic auth to a server that has none stored', async () => {
		await getSettings(SERVER);

		expect(sentToNetwork).toHaveBeenCalledTimes(2);
		sentToNetwork.mock.calls.forEach(([, options]) => {
			expect(options.headers).not.toHaveProperty('Authorization');
		});
	});
});

describe('getSettings — answers after a workspace switch', () => {
	const OTHER_SERVER = 'https://other.example';
	const settingsAnswer = {
		success: true,
		settings: [
			{ _id: 'Site_Name', value: 'Settings Workspace' },
			{ _id: 'Presence_broadcast_disabled', value: true }
		],
		total: 2
	};
	const answerWith = (answer: unknown) => ({ json: () => Promise.resolve(answer) }) as Response;
	const selectWorkspace = (server: string) =>
		jest.mocked(store.getState).mockReturnValue({ server: { server, version: '7.0.0' } } as ReturnType<typeof store.getState>);

	const sentToNetwork = mockGlobalFetch(() => Promise.resolve(answerWith(settingsAnswer)));
	const findServer = jest.fn(() => Promise.resolve({ update: jest.fn() }));
	const writeSettings = jest.fn();

	beforeEach(() => {
		jest.clearAllMocks();
		selectWorkspace(SERVER);
		jest.mocked(database.servers.get).mockReturnValue({ find: findServer } as any);
		jest.mocked(database.servers.write).mockImplementation((work: any) => work());
		(database.active as any).write = writeSettings;
	});

	it('applies the answer while its workspace is still selected', async () => {
		await getSettings(SERVER);

		expect(store.dispatch).toHaveBeenCalledWith({
			type: SETTINGS.ADD,
			payload: { Site_Name: 'Settings Workspace', Presence_broadcast_disabled: true }
		});
		expect(findServer).toHaveBeenCalledWith(SERVER);
		expect(writeSettings).toHaveBeenCalledTimes(1);
	});

	it('drops an answer that arrives after switching to another workspace', async () => {
		sentToNetwork.mockImplementationOnce(() => {
			selectWorkspace(OTHER_SERVER);
			return Promise.resolve(answerWith(settingsAnswer));
		});

		await getSettings(SERVER);

		expect(store.dispatch).not.toHaveBeenCalled();
		expect(setPresenceCap).not.toHaveBeenCalled();
		expect(findServer).not.toHaveBeenCalled();
		expect(writeSettings).not.toHaveBeenCalled();
	});
});
