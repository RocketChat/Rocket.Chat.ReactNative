import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { getLoginServices } from '../connect';
import { store } from '~/lib/store/auxStore';
import { setLoginServices } from '~/actions/login';
import { mockGlobalFetch } from '~/lib/testUtils/mockGlobalFetch';

jest.unmock('@rocket.chat/sdk');

jest.mock('universal-websocket-client', () => jest.fn());

jest.mock('~/lib/services/voip/MediaSessionInstance', () => ({
	mediaSessionInstance: { reset: jest.fn(), drainPendingHangups: jest.fn() }
}));

jest.mock('~/lib/services/twoFactor/twoFactor', () => ({
	twoFactor: jest.fn()
}));

jest.mock('~/i18n', () => ({
	__esModule: true,
	default: { t: jest.fn((key: string) => key) }
}));

jest.mock('~/lib/methods/subscribeRooms', () => ({
	subscribeRooms: jest.fn(),
	unsubscribeRooms: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		setActiveDB: jest.fn(),
		servers: { get: jest.fn(), write: jest.fn() },
		active: { get: jest.fn() }
	}
}));

jest.mock('~/lib/store/auxStore', () => ({
	store: { dispatch: jest.fn(), getState: jest.fn() }
}));

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: { host: undefined }
}));

jest.mock('../../methods/helpers/deviceInfo', () => ({
	...jest.requireActual('../../methods/helpers/deviceInfo'),
	isIOS: true
}));

const SERVER = 'https://login.example';
let payload: unknown;
mockGlobalFetch(() => Promise.resolve({ json: () => Promise.resolve(payload) } as Response));

const dispatchedMap = async (services: unknown[]) => {
	payload = { success: true, services };
	await getLoginServices(SERVER);
	expect(store.dispatch).toHaveBeenCalledTimes(1);
	const action = (store.dispatch as jest.Mock).mock.calls[0][0];
	expect(action.type).toBe(setLoginServices({}).type);
	return action.data as Record<string, any>;
};

beforeEach(() => {
	jest.clearAllMocks();
	RocketChatSettings.customHeaders = {};
});

const realApple = {
	_id: 'ooA7ThRfomqrxuYHh',
	service: 'apple',
	buttonColor: '#000',
	buttonLabelColor: '#FFF',
	buttonLabelText: 'Sign in with Apple',
	clientId: 'com.rocket.open',
	enabled: true,
	loginStyle: 'popup',
	showButton: true,
	hideButtonOnMobile: false
};

describe('getLoginServices naming (iOS)', () => {
	it('P1: Apple without name is stored under key apple with name and authType apple, whatever buttonLabelText is', async () => {
		const map = await dispatchedMap([realApple]);

		expect(Object.keys(map)).toEqual(['apple']);
		expect(map.apple).toMatchObject({ name: 'apple', authType: 'apple' });
	});

	it('P1: Apple with a different buttonLabelText is still keyed apple', async () => {
		const map = await dispatchedMap([{ ...realApple, buttonLabelText: 'Continuar con Apple' }]);

		expect(Object.keys(map)).toEqual(['apple']);
		expect(map.apple).toMatchObject({ name: 'apple', authType: 'apple' });
	});

	it('P2: Apple sent with name apple stays keyed apple', async () => {
		const map = await dispatchedMap([{ ...realApple, name: 'apple' }]);

		expect(Object.keys(map)).toEqual(['apple']);
		expect(map.apple).toMatchObject({ name: 'apple', authType: 'apple' });
	});

	it('P2: google is keyed and named by its name, authType oauth, original fields kept', async () => {
		const google = { _id: 'g', name: 'google', clientId: 'x' };
		const map = await dispatchedMap([google]);

		expect(Object.keys(map)).toEqual(['google']);
		expect(map.google).toEqual({
			...google,
			name: 'google',
			authType: 'oauth'
		});
	});

	it('P2: SAML is keyed and named by buttonLabelText, authType saml, buttonLabelText kept', async () => {
		const map = await dispatchedMap([{ _id: 's', service: 'saml', buttonLabelText: 'Company SSO' }]);

		expect(Object.keys(map)).toEqual(['Company SSO']);
		expect(map['Company SSO']).toMatchObject({
			_id: 's',
			service: 'saml',
			buttonLabelText: 'Company SSO',
			name: 'Company SSO',
			authType: 'saml'
		});
	});

	it('P2: custom OAuth is keyed by buttonLabelText with authType oauth_custom', async () => {
		const map = await dispatchedMap([
			{
				_id: 'c',
				service: 'mycustom',
				custom: true,
				showButton: true,
				buttonLabelText: 'My SSO'
			}
		]);

		expect(Object.keys(map)).toEqual(['My SSO']);
		expect(map['My SSO']).toMatchObject({
			_id: 'c',
			service: 'mycustom',
			name: 'My SSO',
			authType: 'oauth_custom'
		});
	});

	it('P2: Apple marked custom is oauth_custom keyed by buttonLabelText (custom wins over Apple)', async () => {
		const map = await dispatchedMap([
			{
				service: 'apple',
				custom: true,
				showButton: true,
				buttonLabelText: 'Apple SSO'
			}
		]);

		expect(Object.keys(map)).toEqual(['Apple SSO']);
		expect(map['Apple SSO']).toMatchObject({
			name: 'Apple SSO',
			authType: 'oauth_custom'
		});
	});

	it('P2: a service without name or buttonLabelText falls back to its service as key', async () => {
		const map = await dispatchedMap([{ _id: 'cas1', service: 'cas' }]);

		expect(Object.keys(map)).toEqual(['cas']);
		expect(map.cas).toMatchObject({ name: 'cas', authType: 'cas' });
	});

	it('P3: not_supported services are dropped', async () => {
		const map = await dispatchedMap([
			{ service: 'alexaskill2020', custom: true, showButton: false },
			{ _id: 'g', name: 'google' }
		]);

		expect(Object.keys(map)).toEqual(['google']);
	});

	it('dispatches an empty map when the response is not successful', async () => {
		payload = { success: false };
		await getLoginServices(SERVER);

		expect(store.dispatch).toHaveBeenCalledWith(setLoginServices({}));
	});
});
