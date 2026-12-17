import sdk from '~/lib/services/sdk';
import { getRooms } from '../getRooms';

jest.mock('~/lib/services/sdk', () => ({ get: jest.fn() }));

const get = jest.mocked(sdk.get);

beforeEach(() => {
	get.mockReset();
});

it('uses the same server timestamp for both parts of an incremental room sync', async () => {
	const updatedSince = new Date('2025-02-03T04:05:06Z');
	get.mockResolvedValue({ success: true, update: [], remove: [] });
	await getRooms(updatedSince);
	expect(get.mock.calls).toEqual([
		['subscriptions.get', { updatedSince: updatedSince.toISOString() }],
		['rooms.get', { updatedSince: updatedSince.toISOString() }]
	]);
});

it('rejects a partial sync when fetching rooms fails', async () => {
	get.mockResolvedValueOnce({ success: true, update: [], remove: [] }).mockResolvedValueOnce({ success: false, error: null });
	await expect(getRooms()).rejects.toEqual({ success: false, error: null });
});
