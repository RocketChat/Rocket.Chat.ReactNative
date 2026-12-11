import { makeDirectoryAsync } from 'expo-file-system/legacy';

import { getFilePath } from '../../handleMediaDownload';
import { sanitizeLikeString } from '~/lib/database/utils';
import { startSeedingSentMediaCache } from '../seedSentMediaCache';
import { copyVideoThumbnail } from '../../videoThumbnail';

jest.mock('expo-file-system/legacy', () => ({
	documentDirectory: 'file:///documents/',
	getInfoAsync: jest.fn((path: string) =>
		Promise.resolve(path.endsWith('/') ? { exists: true, isDirectory: true } : { exists: false })
	),
	makeDirectoryAsync: jest.fn(() => Promise.resolve()),
	copyAsync: jest.fn(() => Promise.resolve())
}));
const mockFiles = new Map<string, number>();
const mockCopies: { from: string; to: string }[] = [];
const mockCopyResult = { error: undefined as Error | undefined };
jest.mock('expo-file-system', () => ({
	File: class {
		uri: string;

		constructor(mockUri: string) {
			this.uri = mockUri;
		}

		get exists() {
			return mockFiles.has(this.uri);
		}

		copy(destination: { uri: string }) {
			mockCopies.push({ from: this.uri, to: destination.uri });
			mockFiles.set(destination.uri, mockCopyResult.error ? 0 : 1);
			return mockCopyResult.error ? Promise.reject(mockCopyResult.error) : Promise.resolve();
		}

		move(destination: { uri: string }) {
			mockFiles.set(destination.uri, mockFiles.get(this.uri) ?? 0);
			mockFiles.delete(this.uri);
			return Promise.resolve();
		}

		delete() {
			mockFiles.delete(this.uri);
		}
	}
}));
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://server.com' }, settings: { FileUpload_ProtectFiles: true } }) }
}));
jest.mock('../../videoThumbnail', () => ({ copyVideoThumbnail: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: {} } }));
jest.mock('~/lib/encryption', () => ({ Encryption: {} }));
jest.mock('~/lib/database/services/Message', () => ({ getMessageById: jest.fn() }));
jest.mock('~/lib/database/services/Thread', () => ({ getThreadById: jest.fn() }));
jest.mock('~/lib/database/services/ThreadMessage', () => ({ getThreadMessageById: jest.fn() }));

const user = { id: 'user-id', token: 'token' };
const server = 'https://server.com';
const flushPromises = () => new Promise(resolve => setImmediate(resolve));

beforeEach(() => {
	mockFiles.clear();
	mockCopies.length = 0;
	mockCopyResult.error = undefined;
	(makeDirectoryAsync as jest.Mock).mockClear();
});

const seed = (fileInfo: { path: string; type: string }, seedServer = server) =>
	startSeedingSentMediaCache({ fileInfo: { ...fileInfo, size: 1 }, server: seedServer });

const stagedFiles = () => [...mockFiles.keys()].filter(uri => uri.includes('/staging/'));

describe('startSeedingSentMediaCache', () => {
	it('starts copying the picked file before the upload answers', async () => {
		seed({ path: '/private/tmp/my pic.jpg', type: 'image/jpeg' });
		await flushPromises();

		expect(mockCopies).toEqual([
			{ from: 'file:///private/tmp/my pic.jpg', to: expect.stringMatching(/^file:\/\/\/documents\/.+\/staging\/.+\.partial$/) }
		]);
	});

	it('moves the copy to where the sent message looks for its media', async () => {
		const fileUrl = '/file-upload/file-id/my%20pic.jpg';
		const cachedFileUri = await seed({ path: '/private/tmp/my pic.jpg', type: 'image/jpeg' }).place({ fileUrl, user });

		const sentMessagePath = getFilePath({
			type: 'image',
			mimeType: 'image/jpeg',
			urlToCache: `${server}${fileUrl}?rc_token=token&rc_uid=user-id`
		});
		expect(cachedFileUri).toBe(sentMessagePath);
		expect([...mockFiles.keys()]).toEqual([sentMessagePath]);
		expect(mockCopies).toHaveLength(1);
		expect(cachedFileUri).toMatch(/^file:\/\/\/documents\/.+\/file-id\/.+\.jpg$/);
	});

	it('leaves the cache alone for a file that is not image, video or audio', async () => {
		const cachedFileUri = await seed({ path: 'file:///tmp/report.pdf', type: 'application/pdf' }).place({
			fileUrl: '/file-upload/file-id/report.pdf',
			user
		});

		expect(cachedFileUri).toBeNull();
		expect(mockCopies).toHaveLength(0);
	});

	it('leaves nothing in the cache when the copy fails, so the sent message downloads the file instead', async () => {
		const copyError = new Error('No such device');
		mockCopyResult.error = copyError;

		await expect(
			seed({ path: 'file:///sdcard/.transforms/synthetic/picker/0/media/94.mp4', type: 'video/mp4' }).place({
				fileUrl: '/file-upload/file-id/94.mp4',
				user
			})
		).rejects.toBe(copyError);

		expect(mockFiles.size).toBe(0);
	});

	it('deletes the copy of an upload that never reaches the server', async () => {
		const unsent = seed({ path: '/private/tmp/clip.mp4', type: 'video/mp4' });
		await flushPromises();
		expect(stagedFiles()).toHaveLength(1);

		await unsent.discard();

		expect(mockFiles.size).toBe(0);
	});

	it('keeps the placed copy when the upload discards its seed afterwards', async () => {
		const sent = seed({ path: '/private/tmp/pic.jpg', type: 'image/jpeg' });
		const cachedFileUri = await sent.place({ fileUrl: '/file-upload/file-id/pic.jpg', user });

		await sent.discard();

		expect([...mockFiles.keys()]).toEqual([cachedFileUri]);
	});

	it('caches the file in the folder of the workspace it was sent to, not the active one', async () => {
		const uploadServer = 'https://upload.server.com';
		const fileUrl = '/file-upload/file-id/pic.jpg';
		const cachedFileUri = await seed({ path: '/private/tmp/pic.jpg', type: 'image/jpeg' }, uploadServer).place({
			fileUrl,
			user
		});

		const activeWorkspacePath = getFilePath({
			type: 'image',
			mimeType: 'image/jpeg',
			urlToCache: `${uploadServer}${fileUrl}?rc_token=token&rc_uid=user-id`
		});
		expect(cachedFileUri).not.toBe(activeWorkspacePath);
		expect(cachedFileUri).toBe(`file:///documents/${sanitizeLikeString(uploadServer)}/file-id/pic.jpg`);
		expect([...mockFiles.keys()]).toEqual([cachedFileUri]);
	});

	it('keeps the cached video when its frame cannot be copied', async () => {
		(copyVideoThumbnail as jest.Mock).mockRejectedValueOnce(new Error('Source thumbnail does not exist'));

		const cachedFileUri = await seed({ path: '/private/tmp/clip.mp4', type: 'video/mp4' }).place({
			fileUrl: '/file-upload/file-id/clip.mp4',
			user
		});

		expect(cachedFileUri).toMatch(/\/file-id\/clip\.mp4$/);
		expect([...mockFiles.keys()]).toEqual([cachedFileUri]);
	});

	it('hands the picked video frame to the cached copy', async () => {
		await seed({ path: '/private/tmp/clip.mp4', type: 'video/mp4' }).place({ fileUrl: '/file-upload/file-id/clip.mp4', user });

		expect(copyVideoThumbnail).toHaveBeenCalledWith(
			'file:///private/tmp/clip.mp4',
			expect.stringMatching(/\/file-id\/clip\.mp4$/)
		);
	});
});
