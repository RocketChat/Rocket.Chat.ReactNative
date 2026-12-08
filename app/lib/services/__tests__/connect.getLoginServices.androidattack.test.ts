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
	isIOS: false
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

describe('attack: Android never offers Apple', () => {
	const variants = [
		{ service: 'apple' },
		{ name: 'apple', service: 'weird' },
		{ service: 'apple', name: '', buttonLabelText: '' },
		{ service: 'apple', custom: true, showButton: false },
		{ service: 'apple', buttonLabelText: 'Sign in with Apple', showButton: true, hideButtonOnMobile: false }
	];

	it.each(variants.map((v, i) => [i, v] as const))('variant %s is never authType apple nor keyed apple', async (_i, v) => {
		const map = await dispatchedMap([
			{ _id: 'x', ...v },
			{ _id: 'y', ...v }
		]);
		expect(map.apple).toBeUndefined();
		expect(Object.values(map).filter((s: any) => s.authType === 'apple')).toHaveLength(0);
	});

	it('a SAML named apple on Android is kept as saml, not dropped', async () => {
		const map = await dispatchedMap([{ _id: 's', service: 'saml', buttonLabelText: 'apple' }]);
		expect(Object.values(map)).toEqual([expect.objectContaining({ authType: 'saml', name: 'apple' })]);
	});
});
