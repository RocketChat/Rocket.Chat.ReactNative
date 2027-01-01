import { Q } from '@nozbe/watermelondb';

import { clearActiveUsers, setActiveUsers } from '~/actions/activeUsers';
import { setUser } from '~/actions/login';
import { getUserPresence, getUsersPresence, refreshDmUsersPresence } from '../getUsersPresence';

const mockDispatch = jest.fn();
const mockGet = jest.fn();
const mockSubscribeRaw = jest.fn<Promise<void>, [string, unknown[]]>(async () => {});
const mockSubscriptionsQuery = jest.fn(() => ({ fetch: mockFetchSubscriptions }));
const mockFetchSubscriptions = jest.fn();
const mockBatch = jest.fn();
const mockServer = { server: 'https://first.example', version: '7.0.0' };

jest.mock('~/lib/store/auxStore', () => ({
	store: {
		getState: () => ({ server: mockServer, login: { user: { id: 'self' } }, settings: {} }),
		dispatch: (...args: unknown[]) => mockDispatch(...args)
	}
}));

jest.mock('~/lib/services/sdk', () => ({
	get: (...args: unknown[]) => mockGet(...args),
	subscribeRaw: (...args: [string, unknown[]]) => mockSubscribeRaw(...args)
}));

jest.mock('~/lib/database', () => ({
	active: {
		get: (table: string) =>
			table === 'subscriptions'
				? { query: mockSubscriptionsQuery }
				: { query: () => ({ fetch: () => [] }), prepareCreate: jest.fn(), schema: { columns: {}, columnArray: [] } },
		write: (write: () => Promise<void>) => write(),
		batch: (...args: unknown[]) => mockBatch(...args)
	}
}));

beforeEach(() => {
	jest.clearAllMocks();
	mockServer.server = 'https://first.example';
});

it('publishes the first matching status and defaults missing Users to offline', async () => {
	const expiresAt = '2026-12-15T01:00:00.000Z';
	mockGet.mockResolvedValue({
		success: true,
		users: [
			{ _id: 'peer', status: 'away' },
			{ _id: 'self', status: 'busy', statusText: 'Focus', statusExpiresAt: { $date: expiresAt }, statusSource: 'manual' },
			{ _id: 'peer', status: 'online' },
			{ _id: 'unrequested', status: 'online' }
		]
	});

	await getUsersPresence(['self', 'missing', 'peer']);

	const ownPresence = { status: 'busy', statusText: 'Focus', statusExpiresAt: expiresAt, statusSource: 'manual' } as const;
	expect(mockDispatch).toHaveBeenNthCalledWith(1, setUser(ownPresence));
	expect(mockDispatch).toHaveBeenNthCalledWith(
		2,
		setActiveUsers({ self: ownPresence, missing: { status: 'offline' }, peer: { status: 'away' } })
	);
});

it('requests each peer once across open, unarchived Direct Messages', async () => {
	mockFetchSubscriptions.mockResolvedValue([{ uids: ['self', 'peer'] }, { uids: ['peer', 'another-peer', ''] }, {}]);
	mockGet.mockResolvedValue({ success: true, users: [] });

	await refreshDmUsersPresence();

	expect(mockSubscriptionsQuery).toHaveBeenCalledWith(Q.where('t', 'd'), Q.where('open', true), Q.where('archived', false));
	expect(mockGet).toHaveBeenCalledWith('users.presence', { ids: 'peer,another-peer' });
	expect(mockSubscribeRaw).toHaveBeenCalledWith('stream-user-presence', ['', { added: ['peer', 'another-peer'] }]);
});

describe('when the Direct Message presence refresh fails', () => {
	beforeEach(() => mockFetchSubscriptions.mockResolvedValue([{ uids: ['self', 'peer'] }]));

	it('clears the old statuses after an answer the SDK cannot parse', async () => {
		mockGet.mockRejectedValueOnce(new SyntaxError('Unexpected end of JSON input'));

		await refreshDmUsersPresence();

		expect(mockDispatch.mock.calls).toEqual([[clearActiveUsers()]]);
	});

	it('keeps the old statuses when the server is rate limiting', async () => {
		mockGet.mockRejectedValueOnce({ status: 429, data: { success: false } });

		await refreshDmUsersPresence();

		expect(mockDispatch).not.toHaveBeenCalled();
	});

	it('keeps the statuses of the workspace selected while the request was pending', async () => {
		mockGet.mockImplementationOnce(() => {
			mockServer.server = 'https://second.example';
			return Promise.reject(new Error('Aborted'));
		});

		await refreshDmUsersPresence();

		expect(mockDispatch).not.toHaveBeenCalled();
	});

	it('keeps the new statuses when only saving them fails', async () => {
		mockGet.mockResolvedValueOnce({ success: true, users: [{ _id: 'peer', status: 'busy' }] });
		mockBatch.mockRejectedValueOnce(new Error('database is locked'));

		await refreshDmUsersPresence();

		expect(mockBatch).toHaveBeenCalledTimes(1);
		expect(mockDispatch.mock.calls).toEqual([[setActiveUsers({ peer: { status: 'busy' } })]]);
	});
});

it('publishes the refreshed statuses without clearing the others', async () => {
	mockFetchSubscriptions.mockResolvedValue([{ uids: ['self', 'peer'] }]);
	mockGet.mockResolvedValueOnce({ success: true, users: [{ _id: 'peer', status: 'busy' }] });

	await refreshDmUsersPresence();

	expect(mockDispatch.mock.calls).toEqual([[setActiveUsers({ peer: { status: 'busy' } })]]);
});

it('keeps the known statuses when a batch requested by rows fails', async () => {
	jest.useFakeTimers();
	mockGet.mockRejectedValueOnce(new SyntaxError('Unexpected end of JSON input'));

	getUserPresence('peer');
	await jest.advanceTimersByTimeAsync(2000);
	jest.useRealTimers();

	expect(mockGet).toHaveBeenCalledWith('users.presence', { ids: 'peer' });
	expect(mockDispatch).not.toHaveBeenCalled();
});
