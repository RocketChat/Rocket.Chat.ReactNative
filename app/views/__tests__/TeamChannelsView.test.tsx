import { type ComponentType } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import { Provider } from 'react-redux';

import TeamChannelsView from '../TeamChannelsView';
import I18n from '~/i18n';
import Navigation from '~/lib/navigation/appNavigation';
import { getRoomInfo } from '~/lib/services/restApi';
import { initStore } from '~/lib/store/auxStore';
import { mockedStore } from '~/reducers/mockedStore';

const mockSubscriptions = [
	{ id: 'team-rid', rid: 'team-rid', t: 'p', name: 'the-team', teamMain: true, teamId: 'team-id', roles: [] },
	{ id: 'stored-rid', rid: 'stored-rid', t: 'p', name: 'stored-channel', teamId: 'team-id', roles: [] }
];

jest.mock('react-native-safe-area-context', () => ({
	...jest.requireActual('react-native-safe-area-context'),
	useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
	useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
	withSafeAreaInsets: (Wrapped: ComponentType<any>) => (props: object) => (
		<Wrapped {...props} insets={{ top: 0, right: 0, bottom: 0, left: 0 }} />
	)
}));

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: {
			get: () => ({
				find: (id: string) => {
					const subscription = mockSubscriptions.find(({ rid }) => rid === id);
					return subscription ? Promise.resolve(subscription) : Promise.reject(new Error('not found'));
				},
				query: () => ({ fetch: () => Promise.resolve(mockSubscriptions) })
			})
		}
	}
}));

jest.mock('~/lib/services/restApi', () => ({
	getRoomInfo: jest.fn(),
	getTeamListRoom: jest.fn(() =>
		Promise.resolve({
			success: true,
			rooms: [
				{ _id: 'stored-rid', name: 'stored-channel', t: 'p' },
				{ _id: 'other-rid', name: 'other-channel', t: 'c' }
			]
		})
	)
}));

jest.mock('~/lib/navigation/appNavigation', () => ({
	__esModule: true,
	default: { getCurrentRoute: jest.fn(), popTo: jest.fn(), dispatch: jest.fn(), setParams: jest.fn() }
}));

const mockGetRoomInfo = jest.mocked(getRoomInfo);
const mockDispatch = jest.mocked(Navigation.dispatch);
const alert = jest.spyOn(Alert, 'alert');

const openedRoomParams = () => {
	const action = mockDispatch.mock.calls[0][0] as unknown as (state: { routes: object[] }) => {
		payload: { routes: { params: object }[] };
	};
	return action({ routes: [] }).payload.routes[0].params;
};

const alertMessage = () => {
	const [title, message, buttons] = alert.mock.calls[0] as [string, string?, AlertButton[]?];
	return { title, message, buttons };
};

const tapChannel = async (name: string) => {
	const navigation = { setOptions: jest.fn(), pop: jest.fn(), navigate: jest.fn() };
	render(
		<Provider store={mockedStore}>
			<TeamChannelsView navigation={navigation as any} route={{ params: { teamId: 'team-id', joined: true } } as any} />
		</Provider>
	);
	fireEvent.press(await screen.findByText(name));
};

describe('TeamChannelsView', () => {
	beforeAll(() => {
		initStore(mockedStore);
	});

	beforeEach(() => {
		jest.useFakeTimers();
		jest.clearAllMocks();
		jest.spyOn(console, 'count').mockImplementation(() => {});
	});

	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
	});

	it('opens a stored channel without asking the server, even when it cannot be reached', async () => {
		mockGetRoomInfo.mockRejectedValue(new TypeError('Network request failed'));

		await tapChannel('stored-channel');

		await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
		expect(openedRoomParams()).toMatchObject({ rid: 'stored-rid', name: 'stored-channel', t: 'p' });
		expect(mockGetRoomInfo).not.toHaveBeenCalled();
		expect(alert).not.toHaveBeenCalled();
	});

	it('asks the server about a channel that is not stored and carries its join code requirement', async () => {
		mockGetRoomInfo.mockResolvedValue({
			success: true,
			room: { _id: 'other-rid', name: 'other-channel', t: 'c', joinCodeRequired: true }
		} as any);

		await tapChannel('other-channel');

		await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
		expect(mockGetRoomInfo).toHaveBeenCalledWith('other-rid');
		expect(openedRoomParams()).toMatchObject({ rid: 'other-rid', name: 'other-channel', t: 'c', joinCodeRequired: true });
	});

	it('alerts instead of throwing when a channel that is not stored cannot be fetched', async () => {
		mockGetRoomInfo.mockRejectedValue(new TypeError('Network request failed'));

		await tapChannel('other-channel');

		await waitFor(() => expect(alert).toHaveBeenCalled());
		expect(JSON.stringify(alertMessage())).toContain('Network request failed');
		expect(mockDispatch).not.toHaveBeenCalled();
	});

	it('explains a not-allowed answer in the user language', async () => {
		mockGetRoomInfo.mockRejectedValue({ data: { success: false, error: 'not-allowed' } });

		await tapChannel('other-channel');

		await waitFor(() => expect(alert).toHaveBeenCalled());
		expect(JSON.stringify(alertMessage())).toContain(I18n.t('error-not-allowed'));
		expect(mockDispatch).not.toHaveBeenCalled();
	});
});
