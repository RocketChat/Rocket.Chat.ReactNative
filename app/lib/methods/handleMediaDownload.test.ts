import * as FileSystem from 'expo-file-system/legacy';

import {
	cancelDownload,
	downloadMediaFile,
	getFilePath,
	getFilename,
	isDownloadActive,
	matchDownloadUrl,
	persistMessage
} from './handleMediaDownload';
import { emitter } from './helpers/emitter';
import { Encryption } from '../encryption';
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

jest.mock('../store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://server.com' } }) }
}));

jest.mock('../encryption', () => ({
	Encryption: { addFileToDecryptFileQueue: jest.fn() }
}));

jest.mock('expo-file-system/legacy', () => ({
	...jest.requireActual('expo-file-system/legacy'),
	createDownloadResumable: jest.fn()
}));

describe('downloadMediaFile', () => {
	const downloadUrl = 'https://server.com/file-upload/abc/image.png';
	const mockCreateDownloadResumable = FileSystem.createDownloadResumable as jest.Mock;
	const listener = jest.fn();
	let consoleError: jest.SpyInstance;

	beforeEach(() => {
		jest.clearAllMocks();
		emitter.on(`downloadMedia${downloadUrl}`, listener);
		consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
	});

	afterEach(() => {
		emitter.off(`downloadMedia${downloadUrl}`, listener);
		consoleError.mockRestore();
	});

	it.each([
		['is cancelled', () => Promise.resolve(undefined)],
		['fails', () => Promise.reject(new Error('network'))]
	])('tells hooks waiting on the download when it %s', async (_name, downloadAsync) => {
		mockCreateDownloadResumable.mockReturnValue({ downloadAsync });

		await expect(downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl })).rejects.toBeUndefined();

		expect(listener).toHaveBeenCalledWith('');
	});

	it('fails without saving the file when the decrypted file does not match its checksum', async () => {
		mockCreateDownloadResumable.mockReturnValue({ downloadAsync: () => Promise.resolve({ uri: 'file:///cache/image.png' }) });
		(Encryption.addFileToDecryptFileQueue as jest.Mock).mockResolvedValue(null);
		const encryption = { key: { k: 'key' }, iv: 'iv' } as Parameters<typeof downloadMediaFile>[0]['encryption'];

		await expect(
			downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl, encryption, originalChecksum: 'sha' })
		).rejects.toBeUndefined();

		expect(listener).toHaveBeenCalledWith('');
		expect(listener).not.toHaveBeenCalledWith('file:///cache/image.png');
		expect(getMessageById).not.toHaveBeenCalled();
	});

	it('looks up the message and announces an encrypted file once it is decrypted', async () => {
		mockCreateDownloadResumable.mockReturnValue({ downloadAsync: () => Promise.resolve({ uri: 'file:///cache/image.png' }) });
		(Encryption.addFileToDecryptFileQueue as jest.Mock).mockResolvedValue('file:///cache/image.png');
		const encryption = { key: { k: 'key' }, iv: 'iv' } as Parameters<typeof downloadMediaFile>[0]['encryption'];

		await expect(
			downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl, encryption, originalChecksum: 'sha' })
		).resolves.toBe('file:///cache/image.png');

		expect(Encryption.addFileToDecryptFileQueue).toHaveBeenCalledWith('m1', 'file:///cache/image.png', encryption, 'sha');
		expect(getMessageById).toHaveBeenCalledWith('m1');
		expect(listener).toHaveBeenCalledWith('file:///cache/image.png');
		expect(listener).not.toHaveBeenCalledWith('');
	});

	it('stops counting a download as active as soon as it is cancelled', async () => {
		const cancel = deferred();
		mockCreateDownloadResumable.mockReturnValue({
			downloadAsync: () => new Promise(() => {}),
			cancelAsync: () => cancel.promise
		});
		downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl });
		await flush();
		expect(isDownloadActive(downloadUrl)).toBe(true);

		const cancelling = cancelDownload(downloadUrl);
		expect(isDownloadActive(downloadUrl)).toBe(false);
		cancel.resolve();
		await cancelling;
	});

	it('lets a download started after a cancel report when the cancelled one completes late', async () => {
		const cancelled = deferred();
		mockCreateDownloadResumable
			.mockReturnValueOnce({
				downloadAsync: () => cancelled.promise.then(() => ({ uri: 'file:///cache/old.png' })),
				cancelAsync: () => Promise.resolve()
			})
			.mockReturnValueOnce({ downloadAsync: () => new Promise(() => {}) });
		const first = downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl });
		await flush();
		await cancelDownload(downloadUrl);
		downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl });
		await flush();

		cancelled.resolve();
		await first;
		expect(listener).not.toHaveBeenCalled();
		expect(isDownloadActive(downloadUrl)).toBe(true);
	});

	it('tells hooks waiting on a cancelled download when it settles with no newer download', async () => {
		const cancelled = deferred();
		mockCreateDownloadResumable.mockReturnValue({
			downloadAsync: () => cancelled.promise.then(() => undefined),
			cancelAsync: () => Promise.resolve()
		});
		const download = downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl }).catch(() => undefined);
		await flush();
		await cancelDownload(downloadUrl);

		cancelled.resolve();
		await download;
		expect(listener).toHaveBeenCalledWith('');
	});

	it('keeps a download started after a cancel active when the cancelled one settles', async () => {
		const cancelled = deferred();
		mockCreateDownloadResumable
			.mockReturnValueOnce({ downloadAsync: () => cancelled.promise.then(() => undefined), cancelAsync: () => Promise.resolve() })
			.mockReturnValueOnce({ downloadAsync: () => new Promise(() => {}) });
		const first = downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl }).catch(() => undefined);
		await flush();
		await cancelDownload(downloadUrl);
		downloadMediaFile({ messageId: 'm1', type: 'image', downloadUrl });
		await flush();

		cancelled.resolve();
		await first;
		expect(isDownloadActive(downloadUrl)).toBe(true);
		expect(listener).not.toHaveBeenCalledWith('');
	});
});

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
});

describe('matchDownloadUrl', () => {
	it('matches when downloadUrl contains image_url', () => {
		expect(
			matchDownloadUrl({ image_url: '/file-upload/abc/photo.jpg' }, 'https://server.com/file-upload/abc/photo.jpg')
		).toBeTruthy();
	});

	it('matches when downloadUrl contains audio_url', () => {
		expect(
			matchDownloadUrl({ audio_url: '/file-upload/abc/audio.mp3' }, 'https://server.com/file-upload/abc/audio.mp3')
		).toBeTruthy();
	});

	it('matches when downloadUrl contains video_url', () => {
		expect(
			matchDownloadUrl({ video_url: '/file-upload/abc/video.mp4' }, 'https://server.com/file-upload/abc/video.mp4')
		).toBeTruthy();
	});

	it('returns falsy when none of the attachment URLs match', () => {
		expect(
			matchDownloadUrl({ audio_url: '/file-upload/abc/other.mp3' }, 'https://server.com/file-upload/xyz/audio.mp3')
		).toBeFalsy();
	});

	it('returns falsy when the attachment has no URL fields', () => {
		expect(matchDownloadUrl({}, 'https://server.com/file-upload/abc/audio.mp3')).toBeFalsy();
	});

	it('matches when downloadUrl contains title_link', () => {
		expect(
			matchDownloadUrl(
				{ image_url: '/file-upload/thumb/photo.jpg', title_link: '/file-upload/abc/photo.jpg' },
				'https://server.com/file-upload/abc/photo.jpg'
			)
		).toBeTruthy();
	});

	it('does not match image_url against an unrelated audio download', () => {
		expect(
			matchDownloadUrl({ image_url: '/file-upload/abc/photo.jpg' }, 'https://server.com/file-upload/abc/audio.mp3')
		).toBeFalsy();
	});

	it('matches an attachment url with a space against the download url', () => {
		expect(
			matchDownloadUrl(
				{ video_url: '/file-upload/abc/Screen Recording.mov' },
				'https://server.com/file-upload/abc/Screen Recording.mov'
			)
		).toBeTruthy();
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
	const downloadUrl = 'https://server.com/file-upload/abc/photo.jpg';
	const uri = 'file:///local/photo.jpg';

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

		const persisting = persistMessage(messageId, uri, false, downloadUrl);

		// Give an unlocked implementation the chance to prepare now — before the concurrent
		// writer runs — and hold the records pending until its own batch.
		await flush();
		concurrentGate.resolve();

		await expect(Promise.all([concurrentWrite, persisting])).resolves.toBeDefined();

		// All three records committed in one batch, with the downloaded file attached.
		const batched = mockDbBatch.mock.calls.map(call => call.flat()).find(items => items.includes(threadRecord));
		expect(batched).toEqual([messageRecord, threadRecord, threadMessageRecord]);
		[messageRecord, threadRecord, threadMessageRecord].forEach(record => {
			expect(record.attachments[0].title_link).toBe(uri);
			expect(record._preparedState).toBeNull();
		});
	});

	it('keeps the full-size title_link when the downloaded file is a thumbnail', async () => {
		const record = makeFakeRecord(`messages#${messageId}`, {
			attachments: [{ image_url: '/file-upload/thumb/photo.jpg', title_link: '/file-upload/abc/photo.jpg' }]
		});
		(getMessageById as jest.Mock).mockResolvedValue(record);
		(getThreadById as jest.Mock).mockResolvedValue(null);
		(getThreadMessageById as jest.Mock).mockResolvedValue(null);

		await persistMessage(messageId, uri, false, 'https://server.com/file-upload/thumb/photo.jpg');

		expect(record.attachments[0].title_link).toBe('/file-upload/abc/photo.jpg');
	});

	it('replaces title_link when the full-size file is downloaded', async () => {
		const record = makeFakeRecord(`messages#${messageId}`, {
			attachments: [{ image_url: '/file-upload/thumb/photo.jpg', title_link: '/file-upload/abc/photo.jpg' }]
		});
		(getMessageById as jest.Mock).mockResolvedValue(record);
		(getThreadById as jest.Mock).mockResolvedValue(null);
		(getThreadMessageById as jest.Mock).mockResolvedValue(null);

		await persistMessage(messageId, uri, false, downloadUrl);

		expect(record.attachments[0].title_link).toBe(uri);
	});

	it('does not batch when the message is not found locally', async () => {
		(getMessageById as jest.Mock).mockResolvedValue(null);
		(getThreadById as jest.Mock).mockResolvedValue(null);
		(getThreadMessageById as jest.Mock).mockResolvedValue(null);

		await persistMessage(messageId, uri, false, downloadUrl);

		expect(mockDbBatch).not.toHaveBeenCalled();
	});
});
