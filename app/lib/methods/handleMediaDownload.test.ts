import { getFilePath, getFilename, persistMessage } from './handleMediaDownload';
import database from '../database';
import { getMessageById } from '../database/services/Message';
import { getThreadById } from '../database/services/Thread';
import { getThreadMessageById } from '../database/services/ThreadMessage';
import { createBatchMock, deferred, flush, makeFakeRecord } from '../database/__tests__/mockedWatermelonDB';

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

const mockSettings: Record<string, string> = {};
jest.mock('../store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://server.com' }, settings: mockSettings }) }
}));

describe('getFilePath', () => {
	it('derives the cache filename from the unencoded url', () => {
		expect(
			getFilePath({
				type: 'video',
				mimeType: 'video/quicktime',
				urlToCache: 'https://server.com/file-upload/abc/Screen Recording.mov'
			})
		).toContain('/Screen_Recording.mov');
	});

	it('gives urls that differ only in the query their own cache file', () => {
		const first = getFilePath({ type: 'image', urlToCache: 'https://quickchart.io/chart?c=1' });
		const second = getFilePath({ type: 'image', urlToCache: 'https://quickchart.io/chart?c=2' });
		expect(first).not.toBe(second);
	});

	it('keeps the cache file when only the auth params change', () => {
		const url = 'https://server.com/file-upload/abc/photo.jpg';
		const withoutAuth = getFilePath({ type: 'image', mimeType: 'image/jpeg', urlToCache: url });
		const withAuth = getFilePath({ type: 'image', mimeType: 'image/jpeg', urlToCache: `${url}?rc_token=t1&rc_uid=u1` });
		const withOtherAuth = getFilePath({
			type: 'image',
			mimeType: 'image/jpeg',
			urlToCache: `${url}?rc_uid=u2&rc_token=t2`
		});
		expect(withAuth).toBe(withoutAuth);
		expect(withOtherAuth).toBe(withoutAuth);
		expect(withoutAuth).toMatch(/\/abc\/photo\.jpg$/);
	});

	it('ignores the url fragment when hashing the query', () => {
		expect(getFilePath({ type: 'image', mimeType: 'image/png', urlToCache: 'https://quickchart.io/chart?c=1#section' })).toBe(
			getFilePath({ type: 'image', mimeType: 'image/png', urlToCache: 'https://quickchart.io/chart?c=1' })
		);
	});

	it('gives the same cache file to a query whether it is form-encoded or raw', () => {
		const raw = getFilePath({ type: 'audio', urlToCache: 'https://server.com/file-upload/id/a.m4a?x=a b&y=1:2/3&rc_uid=u' });
		const encoded = getFilePath({
			type: 'audio',
			urlToCache: 'https://server.com/file-upload/id/a.m4a?x=a+b&y=1%3A2%2F3&rc_token=t'
		});
		expect(encoded).toBe(raw);
	});

	it('keeps an encoded & inside a value apart from a real separator', () => {
		const encoded = getFilePath({ type: 'image', urlToCache: 'https://quickchart.io/chart?x=a%26b' });
		const separate = getFilePath({ type: 'image', urlToCache: 'https://quickchart.io/chart?x=a&b' });
		expect(encoded).not.toBe(separate);
	});

	it('gives external urls that share their last two path segments their own cache file', () => {
		const first = getFilePath({ type: 'image', mimeType: 'image/png', urlToCache: 'https://a.com/charts/today.png' });
		const otherOrigin = getFilePath({ type: 'image', mimeType: 'image/png', urlToCache: 'https://b.com/charts/today.png' });
		const otherPath = getFilePath({ type: 'image', mimeType: 'image/png', urlToCache: 'https://a.com/v2/charts/today.png' });
		expect(otherOrigin).not.toBe(first);
		expect(otherPath).not.toBe(first);
		expect(first).toMatch(/\/charts\/today-[0-9a-f]{12}\.png$/);
	});

	it('keeps the unhashed cache file for workspace uploads served from the CDN prefix', () => {
		mockSettings.CDN_PREFIX = 'https://cdn.server.com';
		try {
			expect(
				getFilePath({ type: 'image', mimeType: 'image/jpeg', urlToCache: 'https://cdn.server.com/file-upload/abc/photo.jpg' })
			).toMatch(/\/abc\/photo\.jpg$/);
		} finally {
			delete mockSettings.CDN_PREFIX;
		}
	});

	it('keeps the extension last when the query adds a hash', () => {
		expect(getFilePath({ type: 'image', mimeType: 'image/png', urlToCache: 'https://quickchart.io/chart?c=1' })).toMatch(
			/\/chart-[0-9a-f]{12}\.png$/
		);
	});
});

describe('Test the getFilename', () => {
	it('returns the title without changes', () => {
		const { image_type, image_url, title } = {
			title: 'help-image.png',
			image_url: '/file-upload/oTQmb2zRCsYF4pdHv/help-image-url.png',
			image_type: 'image/png'
		};

		const filename = getFilename({ type: 'image', mimeType: image_type, title, url: image_url });
		expect(filename).toBe(title);
	});

	it("returns the title with correct extension based on image_type when the title's extension is wrong", () => {
		const { image_type, image_url, title } = {
			title: 'help-image.MOV',
			image_url: '/file-upload/oTQmb2zRCsYF4pdHv/help-image-url.MOV',
			image_type: 'image/png'
		};

		const filename = getFilename({ type: 'image', mimeType: image_type, title, url: image_url });
		expect(filename).toBe('help-image.png');
	});

	it("returns the filename from image_url when there isn't extension at title", () => {
		const { image_type, image_url, title } = {
			title: 'help-image',
			image_url: '/file-upload/oTQmb2zRCsYF4pdHv/help-image-url.png',
			image_type: 'image/png'
		};

		const filename = getFilename({ type: 'image', mimeType: image_type, title, url: image_url });
		expect(filename).toBe('help-image-url.png');
	});

	it("returns the filename from image_url with correct extension based on image_type when there isn't extension at title and the image_url's extension is wrong", () => {
		const { image_type, image_url, title } = {
			title: 'help-image',
			image_url: '/file-upload/oTQmb2zRCsYF4pdHv/help-image-url.MOV',
			image_type: 'image/png'
		};

		const filename = getFilename({ type: 'image', mimeType: image_type, title, url: image_url });
		expect(filename).toBe('help-image-url.png');
	});

	it("returns the filename from image_url and based on the image_type when there isn't extension either at title and image_url", () => {
		const { image_type, image_url, title } = {
			title: 'help-image',
			image_url: '/file-upload/oTQmb2zRCsYF4pdHv/help-image-url.png',
			image_type: 'image/png'
		};

		const filename = getFilename({ type: 'image', mimeType: image_type, title, url: image_url });
		expect(filename).toBe('help-image-url.png');
	});

	it('returns the filename with the gif extension from a gif sent by tenor/giphy', () => {
		const { image_type, image_url, title } = {
			title: undefined,
			image_url: 'https://media4.giphy.com/media/bGtO3RlAPHkeQ/giphy.gif',
			image_type: undefined
		};

		const filename = getFilename({ type: 'image', mimeType: image_type, title, url: image_url });
		expect(filename).toBe('giphy.gif');
	});
});

describe('persistMessage', () => {
	const messageId = 'KXse45i7gGYE8j4Xb';
	const makeRecord = (debugName: string) =>
		makeFakeRecord(debugName, { attachments: [{ image_url: '/file-upload/abc/photo.jpg' }] });

	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('does not throw "pending changes" when a concurrent writer touches the message mid-persist', async () => {
		const messageRecord = makeRecord(`messages#${messageId}`);
		const threadRecord = makeRecord(`threads#${messageId}`);
		const threadMessageRecord = makeRecord(`thread_messages#${messageId}`);
		(getMessageById as jest.Mock).mockResolvedValue(messageRecord);
		(getThreadById as jest.Mock).mockResolvedValue(threadRecord);
		(getThreadMessageById as jest.Mock).mockResolvedValue(threadMessageRecord);

		const db = (database as any).active;

		// Hold the writer lock — as an incoming message update in a busy room would — and then
		// touch the very record persistMessage is about to prepare.
		const concurrentGate = deferred();
		const concurrentWrite = db.write(async () => {
			await concurrentGate.promise;
			await db.batch([
				messageRecord.prepareUpdate((m: any) => {
					m.msg = 'written by another writer';
				})
			]);
		});

		const persisting = persistMessage(messageId, false);

		// Give an unlocked implementation the chance to prepare now — before the concurrent
		// writer runs — and hold the records pending until its own batch.
		await flush();
		concurrentGate.resolve();

		await expect(Promise.all([concurrentWrite, persisting])).resolves.toBeDefined();

		// All three records committed in one batch, without a local path written into title_link.
		const batched = mockDbBatch.mock.calls.map(call => call.flat()).find(items => items.includes(threadRecord));
		expect(batched).toEqual([messageRecord, threadRecord, threadMessageRecord]);
		[messageRecord, threadRecord, threadMessageRecord].forEach(record => {
			expect(record.attachments[0].title_link).toBeUndefined();
			expect(record._preparedState).toBeNull();
		});
	});

	describe('attachment fields', () => {
		const run = async (attachments: any[], encryption: boolean) => {
			const records = ['messages', 'threads', 'thread_messages'].map(table =>
				makeFakeRecord(`${table}#${messageId}`, { attachments: attachments.map(a => ({ ...a })) })
			);
			(getMessageById as jest.Mock).mockResolvedValue(records[0]);
			(getThreadById as jest.Mock).mockResolvedValue(records[1]);
			(getThreadMessageById as jest.Mock).mockResolvedValue(records[2]);
			await persistMessage(messageId, encryption);
			return records;
		};

		it('clears e2e and leaves every title_link untouched on unencrypted downloads', async () => {
			const records = await run(
				[
					{ image_url: '/file-upload/abc/photo.jpg', title_link: '/file-upload/abc/photo.jpg', e2e: 'done' },
					{ image_url: '/file-upload/other/other.jpg', title_link: '/file-upload/other/other.jpg' }
				],
				false
			);
			records.forEach(record => {
				expect(record.attachments[0].e2e).toBeUndefined();
				expect(record.attachments[0].title_link).toBe('/file-upload/abc/photo.jpg');
				expect(record.attachments[1].title_link).toBe('/file-upload/other/other.jpg');
			});
		});

		it('sets e2e to done and leaves title_link untouched on encrypted downloads', async () => {
			const records = await run(
				[{ image_url: '/file-upload/abc/photo.jpg', title_link: '/file-upload/abc/photo.jpg', e2e: 'pending' }],
				true
			);
			records.forEach(record => {
				expect(record.attachments[0].e2e).toBe('done');
				expect(record.attachments[0].title_link).toBe('/file-upload/abc/photo.jpg');
			});
		});
	});

	it('does not batch when the message is not found locally', async () => {
		(getMessageById as jest.Mock).mockResolvedValue(null);
		(getThreadById as jest.Mock).mockResolvedValue(null);
		(getThreadMessageById as jest.Mock).mockResolvedValue(null);

		await persistMessage(messageId, false);

		expect(mockDbBatch).not.toHaveBeenCalled();
	});
});
