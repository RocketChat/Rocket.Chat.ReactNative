jest.mock('expo-file-system/legacy', () => ({
	getInfoAsync: jest.fn(),
	moveAsync: jest.fn()
}));

jest.mock('expo-video-thumbnails', () => ({
	getThumbnailAsync: jest.fn()
}));

jest.mock('../helpers/log', () => jest.fn());

let mockGetInfoAsync: jest.Mock;
let mockMoveAsync: jest.Mock;
let mockGetThumbnailAsync: jest.Mock;

const VIDEO_A = 'file:///documents/server/messageA/video.mp4';
const VIDEO_B = 'file:///documents/server/messageB/video.mp4';

let videoThumbnail: typeof import('../videoThumbnail');

const deferred = <T>() => {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((onResolve, onReject) => {
		resolve = onResolve;
		reject = onReject;
	});
	return { promise, resolve, reject };
};

describe('videoThumbnail', () => {
	beforeEach(() => {
		jest.resetModules();
		mockGetInfoAsync = require('expo-file-system/legacy').getInfoAsync;
		mockMoveAsync = require('expo-file-system/legacy').moveAsync;
		mockGetThumbnailAsync = require('expo-video-thumbnails').getThumbnailAsync;
		videoThumbnail = require('../videoThumbnail');
		mockGetInfoAsync.mockResolvedValue({ exists: false });
		mockMoveAsync.mockResolvedValue(undefined);
		mockGetThumbnailAsync.mockImplementation((uri: string) => Promise.resolve({ uri: `file:///cache/${uri.length}.jpg` }));
	});

	it('stores the thumbnail next to the video, without the query string', () => {
		const { getVideoThumbnailPath } = videoThumbnail;

		expect(getVideoThumbnailPath(`${VIDEO_A}?rc_uid=1`)).toBe(`${VIDEO_A}.thumbnail.jpg`);
	});

	it('reuses the thumbnail on disk without extracting a frame', async () => {
		mockGetInfoAsync.mockResolvedValue({ exists: true });
		const { loadVideoThumbnail } = videoThumbnail;

		await expect(loadVideoThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);
		expect(mockGetThumbnailAsync).not.toHaveBeenCalled();
	});

	it('extracts once from the local file and moves the frame to the cache path', async () => {
		const { loadVideoThumbnail, getCachedVideoThumbnail } = videoThumbnail;

		await expect(loadVideoThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);

		expect(mockGetThumbnailAsync).toHaveBeenCalledWith(VIDEO_A, expect.objectContaining({ time: 0 }));
		expect(mockMoveAsync).toHaveBeenCalledWith({ from: expect.any(String), to: `${VIDEO_A}.thumbnail.jpg` });
		expect(getCachedVideoThumbnail(VIDEO_A)).toBe(`${VIDEO_A}.thumbnail.jpg`);
	});

	it('shares one request between concurrent and later callers', async () => {
		const { loadVideoThumbnail } = videoThumbnail;

		const first = loadVideoThumbnail(VIDEO_A);
		const second = loadVideoThumbnail(VIDEO_A);
		await Promise.all([first, second]);
		await loadVideoThumbnail(VIDEO_A);

		expect(mockGetInfoAsync).toHaveBeenCalledTimes(1);
		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(1);
	});

	it('extracts one video at a time', async () => {
		const firstExtraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(firstExtraction.promise);
		const { loadVideoThumbnail } = videoThumbnail;

		const first = loadVideoThumbnail(VIDEO_A);
		const second = loadVideoThumbnail(VIDEO_B);
		await new Promise(process.nextTick);

		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(1);

		firstExtraction.resolve({ uri: 'file:///cache/a.jpg' });
		await Promise.all([first, second]);

		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(2);
		expect(mockGetThumbnailAsync).toHaveBeenLastCalledWith(VIDEO_B, expect.anything());
	});

	it('resolves null after a failure, never retries it, and keeps the queue going', async () => {
		mockGetThumbnailAsync.mockRejectedValueOnce(new Error('unsupported'));
		const { loadVideoThumbnail, getCachedVideoThumbnail } = videoThumbnail;

		await expect(loadVideoThumbnail(VIDEO_A)).resolves.toBeNull();
		await expect(loadVideoThumbnail(VIDEO_A)).resolves.toBeNull();
		await expect(loadVideoThumbnail(VIDEO_B)).resolves.toBe(`${VIDEO_B}.thumbnail.jpg`);

		expect(getCachedVideoThumbnail(VIDEO_A)).toBeNull();
		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(2);
	});

	it('notifies subscribers when a thumbnail settles', async () => {
		const { loadVideoThumbnail, subscribeToVideoThumbnails } = videoThumbnail;
		const listener = jest.fn();
		const unsubscribe = subscribeToVideoThumbnails(listener);

		await loadVideoThumbnail(VIDEO_A);
		unsubscribe();
		await loadVideoThumbnail(VIDEO_B);

		expect(listener).toHaveBeenCalledTimes(1);
	});
});
