import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { Provider } from 'react-redux';

import { setUser } from '~/actions/login';
import { getRoomCounters, getUserInfo, toggleBlockUser } from '~/lib/services/restApi';
import { initStore } from '~/lib/store/auxStore';
import { mockedStore } from '~/reducers/mockedStore';
import RoomActionsView from '../index';

jest.mock('~/lib/services/restApi', () => ({
	getRoomCounters: jest.fn(),
	getUserInfo: jest.fn(),
	toggleBlockUser: jest.fn()
}));
jest.mock('~/lib/methods/helpers/hasPermission', () => ({
	hasPermission: jest.fn(() => Promise.resolve([false, false, false, false, false]))
}));
jest.mock('~/lib/hooks/useMasterDetail', () => ({
	withMasterDetail: (component: unknown) => component
}));
jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn(),
	events: {},
	logEvent: jest.fn()
}));
jest.mock('~/containers/Avatar', () => () => null);
jest.mock('../components/CallSection', () => () => null);
jest.mock('../components/CategorySection', () => () => null);

const mockGetUserInfo = jest.mocked(getUserInfo);
const navigation = { navigate: jest.fn() };

const directMessage = {
	id: 'dm-rid',
	rid: 'dm-rid',
	t: 'd',
	name: 'other.user',
	fname: 'Other User',
	uids: ['logged-user-id', 'other-user-id'],
	usernames: ['me.user', 'other.user']
};
const fetchedUser = { _id: 'other-user-id', username: 'other.renamed', name: 'Other Renamed', statusText: 'On vacation' };

const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={mockedStore}>{children}</Provider>;

const renderRoomActions = async (room: Record<string, unknown> = directMessage) => {
	const View = RoomActionsView as any;
	render(<View navigation={navigation} route={{ params: { rid: room.rid, t: room.t, room, joined: true } }} />, {
		wrapper: Wrapper
	});
	await waitFor(() => expect(getRoomCounters).toHaveBeenCalled());
	await act(async () => {});
};

describe('RoomActionsView direct message member', () => {
	beforeAll(() => {
		initStore(mockedStore);
		mockedStore.dispatch(setUser({ id: 'logged-user-id' }));
	});

	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(getRoomCounters).mockResolvedValue({ success: true, joined: true, members: 2 } as any);
	});

	it('requests the other user once and shows their status text', async () => {
		mockGetUserInfo.mockResolvedValue({ success: true, user: fetchedUser } as any);

		await renderRoomActions();

		expect(await screen.findByText('On vacation')).toBeTruthy();
		expect(mockGetUserInfo).toHaveBeenCalledTimes(1);
		expect(mockGetUserInfo).toHaveBeenCalledWith('other-user-id');
	});

	it.each([
		['a group direct message', { ...directMessage, uids: ['logged-user-id', 'b', 'c'], usernames: ['me.user', 'b', 'c'] }],
		['a direct message whose other user is unknown', { rid: 'group-rid', t: 'd', id: 'group-rid', name: 'b, c' }],
		['a channel', { id: 'channel-rid', rid: 'channel-rid', t: 'c', name: 'general' }]
	])('requests no user for %s', async (_description, room) => {
		await renderRoomActions(room);

		expect(mockGetUserInfo).not.toHaveBeenCalled();
	});

	it('opens the report with the fetched user once the request resolves', async () => {
		mockGetUserInfo.mockResolvedValue({ success: true, user: fetchedUser } as any);
		await renderRoomActions();

		fireEvent.press(screen.getByText('Report'));

		expect(navigation.navigate).toHaveBeenCalledWith('ReportUserView', {
			userId: 'other-user-id',
			username: 'other.renamed',
			name: 'Other Renamed'
		});
	});

	it.each([
		['before the request resolves', () => new Promise(() => {})],
		['after the request failed', () => Promise.reject(new Error('offline'))]
	])('opens the report at once with the subscription user when Report is pressed %s', async (_description, respond) => {
		mockGetUserInfo.mockImplementation(respond as typeof getUserInfo);
		await renderRoomActions();

		fireEvent.press(screen.getByText('Report'));

		expect(navigation.navigate).toHaveBeenCalledWith('ReportUserView', {
			userId: 'other-user-id',
			username: 'other.user',
			name: 'Other User'
		});
	});

	it('identifies the user to RoomInfoView before the request resolves', async () => {
		mockGetUserInfo.mockReturnValue(new Promise(() => {}));
		await renderRoomActions();

		fireEvent.press(screen.getByTestId('room-actions-info'));

		expect(navigation.navigate).toHaveBeenCalledWith(
			'RoomInfoView',
			expect.objectContaining({ member: { username: 'other.user', name: 'Other User' } })
		);
	});

	it('blocks the other user before the request resolves', async () => {
		mockGetUserInfo.mockReturnValue(new Promise(() => {}));
		await renderRoomActions();

		fireEvent.press(screen.getByText('Block'));

		await waitFor(() => expect(toggleBlockUser).toHaveBeenCalledWith('dm-rid', 'other-user-id', true));
	});
});
