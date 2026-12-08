import { settings as RocketChatSettings } from '@rocket.chat/sdk';

import { getLoginServices } from '~/lib/services/connect';
import { store } from '~/lib/store/auxStore';
import { setLoginServices } from '~/actions/login';
import { Provider } from 'react-redux';
import { render, screen } from '@testing-library/react-native';

import LoginServices from '~/containers/LoginServices';
import { createMockedStore } from '~/reducers/mockedStore';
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

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isIOS: true
}));

const SERVER = 'https://open.rocket.chat';
let payload: unknown;
mockGlobalFetch(() => Promise.resolve({ json: () => Promise.resolve(payload) } as Response));

jest.mock('~/containers/LoginServices/serviceLogin', () => ({}));

const renderFromPayload = async (services: unknown[]) => {
	payload = { success: true, services };
	await getLoginServices(SERVER);
	const action = (store.dispatch as jest.Mock).mock.calls[0][0];
	const mocked = createMockedStore();
	mocked.dispatch(setLoginServices(action.data));
	return render(
		<Provider store={mocked}>
			<LoginServices separator={false} />
		</Provider>
	);
};

const realApple = {
	_id: 'ooA7ThRfomqrxuYHh',
	service: 'apple',
	buttonLabelText: 'Sign in with Apple',
	buttonColor: '#000',
	buttonLabelColor: '#FFF',
	showButton: true,
	hideButtonOnMobile: false
};

beforeEach(() => {
	jest.clearAllMocks();
	RocketChatSettings.customHeaders = {};
});

describe('attack: rendered Apple button (iOS)', () => {
	it('P1: real open.rocket.chat payload renders apple-monochromatic icon and label "Continue_with Apple"', async () => {
		const { UNSAFE_queryAllByProps } = await renderFromPayload([realApple]);
		expect(UNSAFE_queryAllByProps({ name: 'apple-monochromatic' }).length).toBeGreaterThan(0);
		expect(screen.getByLabelText('Continue_with Apple')).toBeTruthy();
		expect(screen.queryByLabelText(/\?/)).toBeNull();
		expect(screen.queryByText(/Sign in with Apple/)).toBeNull();
		expect(screen.queryByLabelText(/Sign in with Apple/)).toBeNull();
	});

	it('P1: Apple with a localised buttonLabelText still renders Apple label', async () => {
		await renderFromPayload([{ ...realApple, buttonLabelText: 'Continuar con Apple' }]);
		expect(screen.getByLabelText('Continue_with Apple')).toBeTruthy();
	});

	it('P1: Apple with empty buttonLabelText renders Apple label, no "undefined"', async () => {
		await renderFromPayload([{ ...realApple, buttonLabelText: '' }]);
		expect(screen.getByLabelText('Continue_with Apple')).toBeTruthy();
		expect(screen.queryByLabelText(/undefined/)).toBeNull();
	});
});
