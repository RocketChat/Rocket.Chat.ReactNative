import database from '~/lib/database';
import { type TMessageModel } from '~/definitions/IMessage';
import { type TThreadMessageModel } from '~/definitions/IThreadMessage';
import { type TThreadModel } from '~/definitions/IThread';
import { getMessageById, getMessageOrThreadMessageById } from '~/lib/database/services/Message';
import { getThreadById } from '~/lib/database/services/Thread';
import { getThreadMessageById } from '~/lib/database/services/ThreadMessage';

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: {
			get: jest.fn()
		}
	}
}));

jest.mock('~/lib/database/services/ThreadMessage', () => ({
	getThreadMessageById: jest.fn()
}));

jest.mock('~/lib/database/services/Thread', () => ({
	getThreadById: jest.fn()
}));

const mockGet = database.active.get as jest.Mock;
const mockGetThreadMessageById = getThreadMessageById as jest.MockedFunction<typeof getThreadMessageById>;
const mockGetThreadById = getThreadById as jest.MockedFunction<typeof getThreadById>;

let mockFind: jest.Mock;

beforeEach(() => {
	jest.clearAllMocks();
	mockFind = jest.fn();
	mockGet.mockReturnValue({ find: mockFind });
});

describe('getMessageById', () => {
	describe('without tmid', () => {
		it('does not look in the thread tables', async () => {
			mockFind.mockRejectedValue(new Error('not found'));

			await getMessageById('message1');

			expect(mockGetThreadMessageById).not.toHaveBeenCalled();
			expect(mockGetThreadById).not.toHaveBeenCalled();
		});

		it('returns null when the message does not exist', async () => {
			mockFind.mockRejectedValue(new Error('not found'));

			const result = await getMessageById('nonexistent');

			expect(result).toBeNull();
		});
	});

	describe('with tmid', () => {
		it('prefers the thread messages table', async () => {
			const threadMessage = { id: 'message1', msg: 'Thread reply' } as unknown as TThreadMessageModel;
			mockGetThreadMessageById.mockResolvedValue(threadMessage);

			const result = await getMessageById('message1', 'thread-id');

			expect(result).toBe(threadMessage);
			expect(mockGetThreadMessageById).toHaveBeenCalledWith('message1');
			expect(mockFind).not.toHaveBeenCalled();
		});

		it('falls back to the messages table when not a thread message', async () => {
			const parent = { id: 'parent', msg: 'Thread parent' } as unknown as TMessageModel;
			mockGetThreadMessageById.mockResolvedValue(null);
			mockFind.mockResolvedValue(parent);

			const result = await getMessageById('parent', 'thread-id');

			expect(result).toBe(parent);
			expect(mockGetThreadMessageById).toHaveBeenCalledWith('parent');
			expect(mockFind).toHaveBeenCalledWith('parent');
		});

		it('resolves a thread parent stored only in the threads table', async () => {
			const parent = { id: 'parent', msg: 'Thread parent' } as unknown as TThreadModel;
			mockGetThreadMessageById.mockResolvedValue(null);
			mockFind.mockRejectedValue(new Error('not found'));
			mockGetThreadById.mockResolvedValue(parent);

			const result = await getMessageById('parent', 'parent');

			expect(result).toBe(parent);
			expect(mockGetThreadById).toHaveBeenCalledWith('parent');
		});
	});
});

describe('getMessageOrThreadMessageById', () => {
	it('returns the message from the messages table', async () => {
		const message = { id: 'message1' } as unknown as TMessageModel;
		mockFind.mockResolvedValue(message);

		const result = await getMessageOrThreadMessageById('message1');

		expect(result).toBe(message);
		expect(mockGetThreadMessageById).not.toHaveBeenCalled();
	});

	it('falls back to the thread messages table', async () => {
		const threadMessage = { id: 'reply1', msg: 'Thread reply' } as unknown as TThreadMessageModel;
		mockFind.mockRejectedValue(new Error('not found'));
		mockGetThreadMessageById.mockResolvedValue(threadMessage);

		const result = await getMessageOrThreadMessageById('reply1');

		expect(result).toBe(threadMessage);
		expect(mockGetThreadMessageById).toHaveBeenCalledWith('reply1');
	});
});
