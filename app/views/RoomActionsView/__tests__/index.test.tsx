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
const navigation = { navigate: jest.fn(), isFocused: jest.fn(() => true) };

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

const deferUserInfo = () => {
	const { promise, resolve, reject } = Promise.withResolvers<any>();
	mockGetUserInfo.mockReturnValue(promise);
	return { resolve, reject };
};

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
		navigation.isFocused.mockReturnValue(true);
		jest.mocked(getRoomCounters).mockResolvedValue({ success: true, joined: true, members: 2 } as any);
	});

	afterEach(() => {
		jest.useRealTimers();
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

	it('opens the report with the fetched user when Report is pressed before the request resolves', async () => {
		const { resolve } = deferUserInfo();
		await renderRoomActions();

		fireEvent.press(screen.getByText('Report'));
		await act(async () => resolve({ success: true, user: fetchedUser }));

		expect(navigation.navigate).toHaveBeenCalledWith('ReportUserView', {
			userId: 'other-user-id',
			username: 'other.renamed',
			name: 'Other Renamed'
		});
		expect(mockGetUserInfo).toHaveBeenCalledTimes(1);
	});

	it('opens the report with the subscription user when the request fails', async () => {
		const { reject } = deferUserInfo();
		await renderRoomActions();

		fireEvent.press(screen.getByText('Report'));
		await act(async () => reject(new Error('offline')));

		expect(navigation.navigate).toHaveBeenCalledWith('ReportUserView', {
			userId: 'other-user-id',
			username: 'other.user',
			name: 'Other User'
		});
	});

	it('opens the report with the subscription user when the request never answers', async () => {
		deferUserInfo();
		await renderRoomActions();
		jest.useFakeTimers();

		fireEvent.press(screen.getByText('Report'));
		await act(async () => {
			await jest.advanceTimersByTimeAsync(3000);
		});

		expect(navigation.navigate).toHaveBeenCalledWith(
			'ReportUserView',
			expect.objectContaining({ userId: 'other-user-id', username: 'other.user' })
		);
	});

	it('does not open the report when the user left the screen while waiting', async () => {
		const { resolve } = deferUserInfo();
		await renderRoomActions();

		fireEvent.press(screen.getByText('Report'));
		navigation.isFocused.mockReturnValue(false);
		await act(async () => resolve({ success: true, user: fetchedUser }));

		expect(navigation.navigate).not.toHaveBeenCalled();
	});

	it('identifies the user to RoomInfoView before the request resolves', async () => {
		deferUserInfo();
		await renderRoomActions();

		fireEvent.press(screen.getByTestId('room-actions-info'));

		expect(navigation.navigate).toHaveBeenCalledWith(
			'RoomInfoView',
			expect.objectContaining({ member: { username: 'other.user', name: 'Other User' } })
		);
	});

	it('blocks the other user before the request resolves', async () => {
		deferUserInfo();
		await renderRoomActions();

		fireEvent.press(screen.getByText('Block'));

		await waitFor(() => expect(toggleBlockUser).toHaveBeenCalledWith('dm-rid', 'other-user-id', true));
	});
});
