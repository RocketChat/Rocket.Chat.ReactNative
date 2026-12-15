import { persistMessage } from './handleMediaDownload';
import { getMessageById } from '../database/services/Message';
import { getThreadById } from '../database/services/Thread';
import { getThreadMessageById } from '../database/services/ThreadMessage';
import { createBatchMock, makeFakeRecord } from '../database/__tests__/mockedWatermelonDB';

const mockDbBatch = createBatchMock();
jest.mock('../database', () => {
	const { createWriterLock } = require('../database/__tests__/mockedWatermelonDB');
	const write = createWriterLock();
	return {
		__esModule: true,
		default: {
			active: {
				get: jest.fn(),
				write,
				batch: (...args: unknown[]) => mockDbBatch(...args)
			}
		}
	};
});

jest.mock('../database/services/Message', () => ({
	getMessageById: jest.fn()
}));

jest.mock('../database/services/Thread', () => ({
	getThreadById: jest.fn()
}));

jest.mock('../database/services/ThreadMessage', () => ({
	getThreadMessageById: jest.fn()
}));

jest.mock('../store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://server.com' } }) }
}));

describe('persistMessage without encryption', () => {
	it('clears e2e and keeps title_link on every record', async () => {
		const messageId = 'msg';
		const attachments = [{ image_url: '/file-upload/abc/photo.jpg', title_link: '/file-upload/abc/photo.jpg', e2e: 'done' }];
		const records = ['messages', 'threads', 'thread_messages'].map(table =>
			makeFakeRecord(`${table}#${messageId}`, { attachments: attachments.map(a => ({ ...a })) })
		);
		(getMessageById as jest.Mock).mockResolvedValue(records[0]);
		(getThreadById as jest.Mock).mockResolvedValue(records[1]);
		(getThreadMessageById as jest.Mock).mockResolvedValue(records[2]);

		await persistMessage(messageId, 'file:///local/photo.jpg', false, 'https://server.com/file-upload/abc/photo.jpg');

		records.forEach(record => {
			expect(record.attachments[0].e2e).toBeUndefined();
			expect(record.attachments[0].title_link).toBe('/file-upload/abc/photo.jpg');
		});
	});
});
