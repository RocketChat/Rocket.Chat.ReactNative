import { Q } from '@nozbe/watermelondb';

import { setActiveUsers } from '~/actions/activeUsers';
import { setUser } from '~/actions/login';
import { getUsersPresence, refreshDmUsersPresence } from '../getUsersPresence';

const mockDispatch = jest.fn();
const mockGet = jest.fn();
const mockSubscribeRaw = jest.fn<Promise<void>, [string, unknown[]]>(async () => {});
const mockSubscriptionsQuery = jest.fn(() => ({ fetch: mockFetchSubscriptions }));
const mockFetchSubscriptions = jest.fn();
const mockBatch = jest.fn();

jest.mock('~/lib/store/auxStore', () => ({
	store: {
		getState: () => ({ server: { version: '7.0.0' }, login: { user: { id: 'self' } }, settings: {} }),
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

beforeEach(() => jest.clearAllMocks());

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
