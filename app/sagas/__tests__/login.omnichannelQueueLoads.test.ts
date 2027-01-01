const mockStreams: { current: any } = { current: null };
const mockUserWrite: { current: Promise<void> } = { current: Promise.resolve() };

function mockFunctions(...names: string[]) {
	return Object.fromEntries(names.map(name => [name, jest.fn()]));
}

jest.mock('~/lib/methods/getPermissions', () => mockFunctions('getPermissions'));
jest.mock('~/lib/methods/getCustomEmojis', () => mockFunctions('getCustomEmojis'));
jest.mock('~/lib/methods/getRoles', () => mockFunctions('getRoles'));
jest.mock('~/lib/methods/getSlashCommands', () => mockFunctions('getSlashCommands'));
jest.mock('~/lib/methods/getSettings', () => mockFunctions('subscribeSettings'));
jest.mock('~/lib/methods/getUsersPresence', () =>
	mockFunctions('getUserPresence', 'refreshDmUsersPresence', 'subscribeUsersPresence')
);
jest.mock('~/lib/methods/logout', () => mockFunctions('logout', 'removeServerData', 'removeServerDatabase'));
jest.mock('~/lib/methods/helpers/localAuthentication', () => mockFunctions('localAuthenticate'));
jest.mock('~/lib/services/connect', () => mockFunctions('disconnect', 'login', 'loginWithPassword'));
jest.mock('~/lib/services/restApi', () => ({
	...mockFunctions('getUsersRoles', 'registerPushToken', 'saveUserProfile', 'setUserPresenceAway'),
	getAgentDepartments: jest.fn(() => Promise.resolve({ success: true, departments: [] })),
	getRoutingConfig: jest.fn()
}));
jest.mock('~/lib/services/voip/MediaSessionInstance', () => ({ mediaSessionInstance: mockFunctions('init', 'reset') }));
jest.mock('~/lib/services/voip/MediaSessionStore', () => ({
	mediaSessionStore: { getCurrentInstance: jest.fn(() => null) }
}));
jest.mock('~/lib/services/voip/isInActiveVoipCall', () => ({ isInActiveVoipCall: jest.fn(() => false) }));
jest.mock('~/lib/methods/helpers/log', () => ({
	...jest.requireActual('~/lib/methods/helpers/log'),
	__esModule: true,
	default: jest.fn()
}));
jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		get: jest.fn(),
		subscribe: jest.fn(() => Promise.resolve({})),
		onStreamData: (event: string, callback: Function) => {
			mockStreams.current.on(event, callback);
			return Promise.resolve({ stop: () => mockStreams.current.off(event, callback) });
		}
	}
}));
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: { get: jest.fn() },
		servers: {
			get: (collection: string) => ({
				find: () => Promise.resolve({ update: () => mockUserWriteFor(collection) }),
				schema: {}
			}),
			write: (block: () => Promise<void>) => block()
		}
	}
}));

const mockUserWriteFor = (collection: string) => (collection === 'users' ? mockUserWrite.current : Promise.resolve());

import { all, fork } from 'redux-saga/effects';

import loginRoot from '../login';
import inquiryRoot from '~/ee/omnichannel/sagas/inquiry';
import { setEnterpriseModules } from '~/actions/enterpriseModules';
import { loginSuccess, logout, setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { addSettings } from '~/actions/settings';
import { type IUser } from '~/definitions/IUser';
import { inquiryReset } from '~/ee/omnichannel/actions/inquiry';
import { initialState as initialInquiryState } from '~/ee/omnichannel/reducers/inquiry';
import { isOmnichannelModuleAvailable } from '~/lib/methods/enterpriseModules';
import EventEmitter from '~/lib/methods/helpers/events';
import { getRoutingConfig } from '~/lib/services/restApi';
import sdk from '~/lib/services/sdk';
import { initStore } from '~/lib/store/auxStore';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';

const { SDKEventEmitter } = jest.requireActual('@rocket.chat/sdk/lib/emitter');

const OMNICHANNEL_MODULE = 'livechat-enterprise';
const LOGIN_SUCCESS_WINDOW_MS = 2000;
const QUEUE_RETRY_DELAY_MS = 5000;
const AGENT = {
	id: 'agent',
	token: 'agent-token',
	username: 'agent',
	name: 'Agent',
	roles: ['livechat-agent'],
	statusLivechat: 'available',
	avatarETag: 'avatar',
	requirePasswordChange: false
} as Partial<IUser>;

const queueLoads = () => jest.mocked(getRoutingConfig).mock.calls.length;

const licenseWith = (...activeModules: string[]) => ({ success: true, license: { activeModules, hasValidLicense: true } });

const answerLicenseWith = (license: Promise<ReturnType<typeof licenseWith>>) => {
	const get: jest.Mock = jest.mocked(sdk.get);
	get.mockImplementation((route: string) =>
		route === 'licenses.info' ? license : Promise.resolve({ success: true, inquiries: [{ _id: 'waiting', status: 'queued' }] })
	);
};

const serverHasModules = (...activeModules: string[]) => answerLicenseWith(Promise.resolve(licenseWith(...activeModules)));

const openWorkspace = ({ storedModules = [OMNICHANNEL_MODULE] }: { storedModules?: string[] } = {}) => {
	const { store } = createRecordingStore(function* root() {
		yield all([fork(loginRoot), fork(inquiryRoot)]);
	});
	initStore(store as Parameters<typeof initStore>[0]);
	store.dispatch(selectServerSuccess({ server: 'https://omnichannel.rocket.chat', version: '8.4.0', name: 'Omnichannel' }));
	store.dispatch(addSettings({ Livechat_enabled: true }));
	store.dispatch(setEnterpriseModules(storedModules, true));

	const login = async (user: Partial<IUser> = AGENT) => {
		store.dispatch(loginSuccess(user));
		await flushSagaMicrotasks();
	};
	const settleLogin = async () => {
		await jest.advanceTimersByTimeAsync(LOGIN_SUCCESS_WINDOW_MS);
		await flushSagaMicrotasks();
		jest.mocked(getRoutingConfig).mockClear();
	};
	const reconnect = async () => {
		mockStreams.current.emit('connected');
		await flushSagaMicrotasks();
		await login();
	};
	return { store, login, settleLogin, reconnect };
};

const passRetryDelay = async () => {
	await jest.advanceTimersByTimeAsync(QUEUE_RETRY_DELAY_MS);
	await flushSagaMicrotasks();
};

const holdUserWrite = () => {
	let release = () => {};
	mockUserWrite.current = new Promise(resolve => {
		release = resolve;
	});
	return release;
};

beforeEach(() => {
	jest.useFakeTimers();
	jest.spyOn(console, 'log').mockImplementation(() => {});
	mockStreams.current = new SDKEventEmitter();
	mockUserWrite.current = Promise.resolve();
	jest.mocked(getRoutingConfig).mockReset();
	jest.mocked(getRoutingConfig).mockResolvedValue({ showQueue: true } as Awaited<ReturnType<typeof getRoutingConfig>>);
	serverHasModules(OMNICHANNEL_MODULE);
});

afterEach(async () => {
	EventEmitter.emit('INQUIRY_UNSUBSCRIBE');
	await flushSagaMicrotasks();
	cancelSagaTasks();
	jest.useRealTimers();
});

describe('Omnichannel queue loads around login', () => {
	it.each([
		['stored', [OMNICHANNEL_MODULE]],
		['not stored', []]
	])('loads the queue once per login with the Omnichannel module %s', async (_, storedModules) => {
		const { store, login } = openWorkspace({ storedModules });

		await login();

		expect(queueLoads()).toBe(1);
		expect(store.getState().inquiry).toMatchObject({ enabled: true, queued: [{ _id: 'waiting' }] });
	});

	it('loads the queue once per reconnect', async () => {
		const { login, settleLogin, reconnect } = openWorkspace();
		await login();
		await settleLogin();

		await reconnect();

		expect(queueLoads()).toBe(1);
	});

	it.each([
		['presence', { status: 'away', statusText: '' }],
		['avatar', { avatarETag: 'new-avatar' }]
	] as [string, Partial<IUser>][])('loads the queue when the %s changes during the user write', async (_, update) => {
		const { store, login } = openWorkspace();
		const releaseUserWrite = holdUserWrite();

		await login();
		store.dispatch(setUser(update));
		releaseUserWrite();
		await flushSagaMicrotasks();

		expect(queueLoads()).toBe(1);
		expect(store.getState().inquiry.queued).toEqual([{ _id: 'waiting', status: 'queued' }]);
	});

	it('loads the queue when the Omnichannel module was added while offline', async () => {
		serverHasModules();
		const { store, login, settleLogin, reconnect } = openWorkspace({ storedModules: [] });
		await login();
		await settleLogin();
		serverHasModules(OMNICHANNEL_MODULE);

		await reconnect();

		expect(queueLoads()).toBe(1);
		expect(store.getState().inquiry).toMatchObject({ enabled: true, queued: [{ _id: 'waiting' }] });
	});

	it('makes the queue unavailable without loading it again when the Omnichannel module was removed while offline', async () => {
		const { login, settleLogin, reconnect } = openWorkspace();
		await login();
		await settleLogin();
		serverHasModules();

		await reconnect();

		expect(isOmnichannelModuleAvailable()).toBe(false);
		expect(queueLoads()).toBe(1);
	});

	it('loads the queue when Omnichannel turns out to be enabled after the login used an old setting', async () => {
		const { store, login } = openWorkspace();
		store.dispatch(addSettings({ Livechat_enabled: false }));
		let answerLicense = (_license: ReturnType<typeof licenseWith>) => {};
		answerLicenseWith(
			new Promise(resolve => {
				answerLicense = resolve;
			})
		);

		await login();
		store.dispatch(addSettings({ Livechat_enabled: true }));
		answerLicense(licenseWith(OMNICHANNEL_MODULE));
		await flushSagaMicrotasks();

		expect(queueLoads()).toBe(1);
	});

	it('loads the queue when the agent becomes available and resets it when the agent becomes not available', async () => {
		const { store, login, settleLogin } = openWorkspace();
		await login({ ...AGENT, statusLivechat: 'not-available' } as Partial<IUser>);
		expect(queueLoads()).toBe(0);
		await settleLogin();

		store.dispatch(setUser({ statusLivechat: 'available' }));
		await flushSagaMicrotasks();
		expect(queueLoads()).toBe(1);
		expect(store.getState().inquiry).toMatchObject({ enabled: true, queued: [{ _id: 'waiting' }] });

		store.dispatch(setUser({ statusLivechat: 'not-available' }));
		await flushSagaMicrotasks();
		expect(queueLoads()).toBe(1);
		expect(store.getState().inquiry).toEqual(initialInquiryState);
	});

	it('loads the queue on the second try when the first one fails', async () => {
		jest.mocked(getRoutingConfig).mockRejectedValueOnce(new Error('offline'));
		const { store, login } = openWorkspace();

		await login();
		expect(store.getState().inquiry).toEqual(initialInquiryState);
		await passRetryDelay();

		expect(queueLoads()).toBe(2);
		expect(store.getState().inquiry).toMatchObject({ enabled: true, queued: [{ _id: 'waiting' }] });
	});

	it('stops after the second failed try and keeps the error', async () => {
		const error = new Error('offline');
		jest.mocked(getRoutingConfig).mockRejectedValue(error);
		const { store, login } = openWorkspace();

		await login();
		await passRetryDelay();
		await passRetryDelay();

		expect(queueLoads()).toBe(2);
		expect(store.getState().inquiry.error).toBe(error);
	});

	it.each([
		['the queue is reset', inquiryReset()],
		['the user logs out', logout()]
	])('does not try again when %s before the second try', async (_, action) => {
		jest.mocked(getRoutingConfig).mockRejectedValueOnce(new Error('offline'));
		const { store, login } = openWorkspace();

		await login();
		store.dispatch(action);
		await passRetryDelay();

		expect(queueLoads()).toBe(1);
	});
});
