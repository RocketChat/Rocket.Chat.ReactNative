import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { getLoginServices } from '../connect';
import { store } from '~/lib/store/auxStore';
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
	const action = (store.dispatch as jest.Mock).mock.calls[0][0];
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
	showButton: true,
	hideButtonOnMobile: false
};

describe('attack: getLoginServices naming (iOS)', () => {
	it('P1: name apple but a different service is keyed apple', async () => {
		const map = await dispatchedMap([{ _id: 'a', name: 'apple', service: 'weird', buttonLabelText: 'Sign in with Apple' }]);
		expect(Object.keys(map)).toEqual(['apple']);
		expect(map.apple).toMatchObject({ name: 'apple', authType: 'apple' });
	});

	it('P1: Apple with empty-string buttonLabelText and name is keyed apple', async () => {
		const map = await dispatchedMap([{ ...realApple, name: '', buttonLabelText: '' }]);
		expect(Object.keys(map)).toEqual(['apple']);
		expect(map.apple).toMatchObject({ name: 'apple', authType: 'apple' });
	});

	it('P1: Apple with showButton false and custom false is still apple', async () => {
		const map = await dispatchedMap([{ ...realApple, custom: false, showButton: false }]);
		expect(map.apple).toMatchObject({ name: 'apple', authType: 'apple' });
	});

	it('P2: Apple with custom true and showButton false is not oauth_custom; it stays apple keyed apple', async () => {
		const map = await dispatchedMap([{ ...realApple, custom: true, showButton: false }]);
		expect(Object.keys(map)).toEqual(['apple']);
		expect(map.apple).toMatchObject({ name: 'apple', authType: 'apple' });
	});

	it('P1: two Apple entries collapse to a single apple key', async () => {
		const map = await dispatchedMap([realApple, { ...realApple, _id: 'second' }]);
		expect(Object.keys(map)).toEqual(['apple']);
	});

	it('P2: a SAML service whose buttonLabelText is "apple" keeps authType saml', async () => {
		const map = await dispatchedMap([{ _id: 's', service: 'saml', buttonLabelText: 'apple' }]);
		expect(Object.values(map)).toHaveLength(1);
		expect(Object.values(map)[0]).toMatchObject({ authType: 'saml', name: 'apple', service: 'saml' });
	});

	it('P3: service "Apple" (capitalised) is not offered as Apple sign-in', async () => {
		const map = await dispatchedMap([{ ...realApple, service: 'Apple' }]);
		expect(Object.values(map).filter((s: any) => s.authType === 'apple')).toHaveLength(0);
	});

	it('P2: non-Apple services preserve original fields and order-independent keys with Apple present', async () => {
		const google = { _id: 'g', name: 'google', clientId: 'x' };
		const map = await dispatchedMap([realApple, google]);
		expect(map.google).toEqual({ ...google, name: 'google', authType: 'oauth' });
		expect(map.apple).toMatchObject({
			name: 'apple',
			authType: 'apple',
			_id: realApple._id,
			buttonLabelText: 'Sign in with Apple'
		});
	});

	it('P3: unsupported services are dropped even when empty-string fields', async () => {
		const map = await dispatchedMap([{ service: '', name: '', buttonLabelText: '' }, { name: 'bogus' }]);
		expect(Object.keys(map)).toEqual([]);
	});
});
