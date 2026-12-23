import { Q } from '@nozbe/watermelondb';

import database from '~/lib/database';
import { getDiscussionChannels } from '~/lib/database/services/Discussion';
import { getMessageOrThreadMessageById } from '~/lib/database/services/Message';
import { getThreadById } from '~/lib/database/services/Thread';

jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: { get: jest.fn() } } }));
jest.mock('~/lib/database/services/Message', () => ({ getMessageOrThreadMessageById: jest.fn() }));
jest.mock('~/lib/database/services/Thread', () => ({ getThreadById: jest.fn() }));

const DISCUSSION_NAME = 'oBQqALQgLGiATgdHp';
const mentioned = { _id: 'd1', name: DISCUSSION_NAME, fname: 'Release planning' };
const general = { _id: 'c1', name: 'general', fname: 'general' };

const mockGet = database.active.get as jest.Mock;
const mockGetMessage = getMessageOrThreadMessageById as jest.Mock;
const mockGetThread = getThreadById as jest.Mock;
const mockQuery = jest.fn();

const mockSubscriptions = (subscriptions: object[]) =>
	mockQuery.mockReturnValue({ fetch: jest.fn().mockResolvedValue(subscriptions) });

beforeEach(() => {
	jest.clearAllMocks();
	mockGet.mockReturnValue({ query: mockQuery });
	mockSubscriptions([]);
	mockGetMessage.mockResolvedValue(null);
	mockGetThread.mockResolvedValue(null);
});

describe('getDiscussionChannels', () => {
	it('names a discussion from its subscription, looking at discussions only', async () => {
		mockSubscriptions([{ rid: 'd1', name: DISCUSSION_NAME, fname: 'Release planning' }]);

		await expect(getDiscussionChannels([DISCUSSION_NAME])).resolves.toEqual([mentioned]);
		expect(mockQuery).toHaveBeenCalledWith(Q.where('name', Q.oneOf([DISCUSSION_NAME])), Q.where('prid', Q.notEq(null)));
	});

	it('names an unsubscribed discussion from the quoted message, without its other channels', async () => {
		mockGetMessage.mockResolvedValue({ channels: [general, mentioned] });

		await expect(getDiscussionChannels([DISCUSSION_NAME], 'message-1')).resolves.toEqual([mentioned]);
		expect(mockGetMessage).toHaveBeenCalledWith('message-1');
	});

	it('falls back to the thread record when the message is not stored', async () => {
		mockGetThread.mockResolvedValue({ channels: [mentioned] });

		await expect(getDiscussionChannels([DISCUSSION_NAME], 'thread-1')).resolves.toEqual([mentioned]);
	});

	it('finds nothing when the app stores neither the subscription nor the message', async () => {
		await expect(getDiscussionChannels([DISCUSSION_NAME], 'message-1')).resolves.toEqual([]);
	});
});
