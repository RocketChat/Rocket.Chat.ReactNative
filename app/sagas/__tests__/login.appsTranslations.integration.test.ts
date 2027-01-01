jest.unmock('@rocket.chat/sdk');

import type { Store } from 'redux';

import type { MockConnection } from '~/lib/testUtils/sdkIntegration';
import type * as SdkIntegration from '~/lib/testUtils/sdkIntegration';

const mockConnections: MockConnection[] = [];

jest.mock('universal-websocket-client', () =>
	jest.fn().mockImplementation(() => {
		const sdkIntegration = jest.requireActual<typeof SdkIntegration>('~/lib/testUtils/sdkIntegration');
		return new sdkIntegration.MockConnection(mockConnections);
	})
);

jest.mock('~/lib/methods/helpers/localAuthentication', () => ({
	localAuthenticate: jest.fn()
}));

jest.mock('~/lib/services/restApi', () => ({
	getUsersRoles: jest.fn(() => []),
	registerPushToken: jest.fn(),
	setUserPresenceAway: jest.fn()
}));

jest.mock('~/lib/services/voip/MediaSessionInstance', () => ({
	mediaSessionInstance: { init: jest.fn(), reset: jest.fn(), drainPendingHangups: jest.fn() }
}));

jest.mock('~/lib/services/voip/MediaSessionStore', () => ({
	mediaSessionStore: { getCurrentInstance: jest.fn(() => null) }
}));

jest.mock('~/lib/services/twoFactor/twoFactor', () => ({
	twoFactor: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn(),
	events: {},
	logEvent: jest.fn()
}));

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		setActiveDB: jest.fn(),
		servers: { get: jest.fn(), write: jest.fn() },
		active: { get: jest.fn(), write: jest.fn(), batch: jest.fn() }
	}
}));

import { loginRequest } from '~/actions/login';
import { selectServerRequest, selectServerSuccess } from '~/actions/server';
import { useAppsStore } from '~/lib/apps/appsStore';
import databaseModule from '~/lib/database';
import { connect } from '~/lib/services/connect';
import sdk from '~/lib/services/sdk';
import { initStore } from '~/lib/store/auxStore';
import { cancelSagaTasks, createRecordingStore } from '~/lib/testUtils/sagaStore';
import { flushMicrotasksAndTimers, latestConnection, makeCollection, receiveFrame } from '~/lib/testUtils/sdkIntegration';
import loginRoot from '../login';

const SERVER = 'https://open.rocket.chat';
const OTHER_SERVER = 'https://other.rocket.chat';
const CLOSED = 3;
const SOCKET_REOPEN_DELAY = 20000;

interface IInstalledApp {
	id: string;
	label: string;
	languages: Record<string, Record<string, string>>;
}

const POLL_APP: IInstalledApp = { id: 'poll', label: 'create', languages: { en: { create: 'Create poll' } } };
const NOTES_APP: IInstalledApp = { id: 'notes', label: 'add', languages: { en: { add: 'Add note' } } };

const database = databaseModule as unknown as Record<'active' | 'servers', { get: jest.Mock; write: jest.Mock }>;

let store: Store;
let installedApps: IInstalledApp[];
let failingPaths: string[];
let requestedUrls: string[];

const requestsTo = (path: string) => requestedUrls.filter(url => url.endsWith(path));

const responseBodyFor = (url: string) => {
	if (url.endsWith('/api/apps/languages')) {
		return { apps: installedApps.map(({ id, languages }) => ({ id, languages })) };
	}
	if (url.endsWith('/api/apps/actionButtons')) {
		return installedApps.map(({ id, label }) => ({
			appId: id,
			actionId: label,
			labelI18n: label,
			context: 'messageBoxAction'
		}));
	}
	if (url.includes('/api/v1/login')) {
		return {
			status: 'success',
			data: { userId: 'user-id', authToken: 'auth-token', me: { username: 'the-user', roles: ['user'], settings: {} } }
		};
	}
	return { success: false };
};

const openLatestSocket = async () => {
	latestConnection(mockConnections).onopen();
	await flushMicrotasksAndTimers();
};

const logIn = async () => {
	({ store } = createRecordingStore(loginRoot));
	initStore(store);
	store.dispatch(selectServerSuccess({ server: SERVER, name: 'Open', version: '8.9.0' }));
	await connect({ server: SERVER });
	await flushMicrotasksAndTimers();
	await openLatestSocket();
	store.dispatch(loginRequest({ resume: 'auth-token' }));
	await flushMicrotasksAndTimers();
};

const dropSocket = async () => {
	const dropped = latestConnection(mockConnections);
	dropped.readyState = CLOSED;
	dropped.onclose({ code: 1006 });
	await flushMicrotasksAndTimers();
};

const reconnect = async () => {
	const connectionsBefore = mockConnections.length;
	const loginsBefore = requestsTo('/api/v1/login').length;
	await dropSocket();
	await jest.advanceTimersByTimeAsync(SOCKET_REOPEN_DELAY);
	expect(mockConnections).toHaveLength(connectionsBefore + 1);
	await openLatestSocket();
	expect(requestsTo('/api/v1/login')).toHaveLength(loginsBefore + 1);
};

const receiveAppEvent = async (event: string) => {
	receiveFrame(latestConnection(mockConnections), {
		msg: 'changed',
		collection: 'stream-apps',
		id: 'id',
		fields: { eventName: 'apps', args: [[event, ['poll']]] }
	});
	await flushMicrotasksAndTimers();
};

beforeEach(() => {
	jest.useFakeTimers();
	mockConnections.length = 0;
	installedApps = [POLL_APP];
	failingPaths = [];
	requestedUrls = [];
	[database.active, database.servers].forEach(({ get, write }) => {
		get.mockImplementation(makeCollection);
		write.mockImplementation((block: () => unknown) => block());
	});
	global.fetch = jest.fn((url: unknown) => {
		const requestedUrl = String(url);
		requestedUrls.push(requestedUrl);
		const ok = !failingPaths.some(path => requestedUrl.endsWith(path));
		return Promise.resolve({
			ok,
			status: ok ? 200 : 500,
			json: () => Promise.resolve(responseBodyFor(requestedUrl))
		});
	}) as unknown as typeof fetch;
});

afterEach(async () => {
	cancelSagaTasks();
	sdk.disconnect();
	useAppsStore.getState().reset();
	await flushMicrotasksAndTimers();
	jest.useRealTimers();
});

describe('login saga — app translations across reconnects', () => {
	it('downloads the translations at login and not again on three reconnects, which still refresh the buttons', async () => {
		await logIn();
		expect(requestsTo('/api/apps/languages')).toHaveLength(1);

		await reconnect();
		await reconnect();
		await reconnect();

		expect(requestsTo('/api/apps/languages')).toHaveLength(1);
		expect(requestsTo('/api/apps/actionButtons')).toHaveLength(4);
		expect(useAppsStore.getState().translations).toEqual({ poll: POLL_APP.languages });
	});

	it('downloads the translations of an app installed while disconnected', async () => {
		await logIn();
		installedApps = [POLL_APP, NOTES_APP];

		await reconnect();

		expect(useAppsStore.getState().translations).toEqual({ poll: POLL_APP.languages, notes: NOTES_APP.languages });
	});

	it('downloads the translations when an app updated while disconnected brings a new button label', async () => {
		await logIn();
		const updatedApp = { ...POLL_APP, label: 'start', languages: { en: { start: 'Start poll' } } };
		installedApps = [updatedApp];

		await reconnect();

		expect(useAppsStore.getState().translations).toEqual({ poll: updatedApp.languages });
	});

	it('downloads the translations on reconnect for a label that actions/changed added while connected', async () => {
		await logIn();
		const updatedApp = { ...POLL_APP, label: 'start', languages: { en: { start: 'Start poll' } } };
		installedApps = [updatedApp];
		await receiveAppEvent('actions/changed');
		expect(useAppsStore.getState().actionButtons).toEqual([expect.objectContaining({ labelI18n: 'start' })]);

		await reconnect();

		expect(useAppsStore.getState().translations).toEqual({ poll: updatedApp.languages });
	});

	it('downloads the translations when a new button label was cached only in another language', async () => {
		installedApps = [{ ...POLL_APP, languages: { en: { create: 'Create poll' }, fr: { start: 'Lancer' } } }];
		await logIn();
		const updatedApp = { ...POLL_APP, label: 'start', languages: { en: { start: 'Start poll' }, fr: { start: 'Lancer' } } };
		installedApps = [updatedApp];

		await reconnect();

		expect(useAppsStore.getState().translations).toEqual({ poll: updatedApp.languages });
	});

	it('downloads the translations of an app removed without translations and reinstalled with them while disconnected', async () => {
		installedApps = [{ ...POLL_APP, languages: {} }];
		await logIn();
		installedApps = [];
		await receiveAppEvent('app/removed');
		installedApps = [POLL_APP];

		await reconnect();

		expect(useAppsStore.getState().translations).toEqual({ poll: POLL_APP.languages });
	});

	it('does not download again on every reconnect for an app that ships no translations', async () => {
		installedApps = [{ ...POLL_APP, languages: {} }];
		await logIn();

		await reconnect();

		expect(requestsTo('/api/apps/languages')).toHaveLength(1);
	});

	it('retries on reconnect when the first download failed', async () => {
		failingPaths = ['/api/apps/languages'];
		await logIn();
		expect(useAppsStore.getState().translations).toEqual({});
		failingPaths = [];

		await reconnect();

		expect(useAppsStore.getState().translations).toEqual({ poll: POLL_APP.languages });
	});

	it('retries on reconnect when the download for an app update failed', async () => {
		await logIn();
		const rewordedApp = { ...POLL_APP, languages: { en: { create: 'New poll' } } };
		installedApps = [rewordedApp];
		failingPaths = ['/api/apps/languages'];
		await receiveAppEvent('app/updated');
		expect(requestsTo('/api/apps/languages')).toHaveLength(2);
		failingPaths = [];

		await reconnect();

		expect(useAppsStore.getState().translations).toEqual({ poll: rewordedApp.languages });
	});

	it.each(['app/added', 'app/updated', 'app/removed'])(
		'downloads the translations again on %s after a reconnect',
		async event => {
			await logIn();
			await reconnect();
			const downloadsBefore = requestsTo('/api/apps/languages').length;

			await receiveAppEvent(event);

			expect(requestsTo('/api/apps/languages')).toHaveLength(downloadsBefore + 1);
		}
	);

	it('downloads the translations of the new workspace after a switch', async () => {
		await logIn();
		installedApps = [NOTES_APP];

		store.dispatch(selectServerRequest(OTHER_SERVER, '8.9.0'));
		await connect({ server: OTHER_SERVER });
		await flushMicrotasksAndTimers();
		await openLatestSocket();

		expect(requestsTo(`${OTHER_SERVER}/api/apps/languages`)).toHaveLength(1);
		expect(useAppsStore.getState().translations).toEqual({ notes: NOTES_APP.languages });
	});
});
