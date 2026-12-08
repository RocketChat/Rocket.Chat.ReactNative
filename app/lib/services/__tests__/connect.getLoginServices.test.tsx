import { settings as RocketChatSettings } from '@rocket.chat/sdk';
import { Provider } from 'react-redux';
import { render, screen } from '@testing-library/react-native';

import { getLoginServices } from '../connect';
import { store } from '~/lib/store/auxStore';
import { setLoginServices } from '~/actions/login';
import { mockGlobalFetch } from '~/lib/testUtils/mockGlobalFetch';
import { createMockedStore } from '~/reducers/mockedStore';
import LoginServices from '~/containers/LoginServices';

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

jest.mock('~/containers/LoginServices/serviceLogin', () => ({}));

jest.mock('../../methods/helpers/deviceInfo', () => ({
	...jest.requireActual('../../methods/helpers/deviceInfo'),
	isIOS: true
}));

let payload: unknown;
mockGlobalFetch(() => Promise.resolve({ json: () => Promise.resolve(payload) } as Response));

const loadServices = async (services: unknown[]) => {
	payload = { success: true, services };
	await getLoginServices('https://open.rocket.chat');
	const action = (store.dispatch as jest.Mock).mock.calls[0][0];
	return action.data as Record<string, any>;
};

const authTypesAndNames = (map: Record<string, any>) => Object.values(map).map(service => [service.authType, service.name]);

const apple = {
	_id: 'ooA7ThRfomqrxuYHh',
	service: 'apple',
	buttonColor: '#000',
	buttonLabelColor: '#FFF',
	buttonLabelText: 'Sign in with Apple',
	clientId: 'com.rocket.open',
	showButton: true,
	hideButtonOnMobile: false
};

beforeEach(() => {
	jest.clearAllMocks();
	RocketChatSettings.customHeaders = {};
});

describe('getLoginServices', () => {
	it('names Apple sign-in "apple" instead of its button label', async () => {
		const map = await loadServices([apple, { ...apple, _id: 'a2', buttonLabelText: 'Continuar con Apple' }]);

		expect(authTypesAndNames(map)).toEqual([
			['apple', 'apple'],
			['apple', 'apple']
		]);
		expect(map[apple._id]).toMatchObject({ buttonLabelText: 'Sign in with Apple', buttonColor: '#000' });
	});

	it('keeps naming other providers by name, then button label, then service', async () => {
		const map = await loadServices([
			{ _id: 'g', name: 'google', buttonLabelText: 'Google SSO' },
			{ _id: 's', service: 'saml', buttonLabelText: 'Company SSO' },
			{ _id: 'c', service: 'mycustom', custom: true, showButton: true, buttonLabelText: 'My SSO' },
			{ _id: 'ac', service: 'apple', custom: true, showButton: true, buttonLabelText: 'Apple SSO' },
			{ _id: 'cas', service: 'cas' }
		]);

		expect(authTypesAndNames(map)).toEqual([
			['oauth', 'google'],
			['saml', 'Company SSO'],
			['oauth_custom', 'My SSO'],
			['oauth_custom', 'Apple SSO'],
			['cas', 'cas']
		]);
	});

	it('keeps Apple and a provider labelled "apple" as separate entries', async () => {
		const map = await loadServices([
			{ _id: 's', service: 'saml', buttonLabelText: 'apple' },
			apple,
			{ _id: 'c', service: 'x', custom: true, showButton: true, buttonLabelText: 'apple' }
		]);

		expect(authTypesAndNames(map)).toEqual([
			['saml', 'apple'],
			['apple', 'apple'],
			['oauth_custom', 'apple']
		]);
	});

	it('drops unsupported providers', async () => {
		const map = await loadServices([{ _id: 'x', service: 'alexaskill2020', custom: true, showButton: false }]);

		expect(map).toEqual({});
	});

	it('shows the Apple icon and label on the login button', async () => {
		const map = await loadServices([apple]);
		const mockedStore = createMockedStore();
		mockedStore.dispatch(setLoginServices(map));

		const { UNSAFE_queryAllByProps } = render(
			<Provider store={mockedStore}>
				<LoginServices separator={false} />
			</Provider>
		);

		expect(UNSAFE_queryAllByProps({ name: 'apple-monochromatic' })).not.toHaveLength(0);
		expect(screen.getByLabelText('Continue_with Apple')).toBeTruthy();
		expect(screen.queryByText(/Sign in with Apple/)).toBeNull();
	});
});
