jest.mock('expo-file-system/legacy', () => ({
	documentDirectory: 'file:///documents/',
	cacheDirectory: 'file:///cache/',
	getInfoAsync: jest.fn(),
	moveAsync: jest.fn(),
	copyAsync: jest.fn()
}));

const mockDeletedFiles = new Set<string>();
jest.mock('expo-file-system', () => ({
	File: class {
		uri: string;

		constructor(mockUri: string) {
			this.uri = mockUri;
		}

		get exists() {
			return !mockDeletedFiles.has(this.uri);
		}
	}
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
const VIDEO_C = 'file:///documents/server/messageC/video.mp4';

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

const loadThumbnail = async (videoUri: string) => {
	await videoThumbnail.loadVideoThumbnail(videoUri);
	return videoThumbnail.getCachedVideoThumbnail(videoUri);
};

describe('videoThumbnail', () => {
	beforeEach(() => {
		jest.resetModules();
		mockGetInfoAsync = require('expo-file-system/legacy').getInfoAsync;
		mockMoveAsync = require('expo-file-system/legacy').moveAsync;
		mockGetThumbnailAsync = require('expo-video-thumbnails').getThumbnailAsync;
		videoThumbnail = require('../videoThumbnail');
		mockDeletedFiles.clear();
		mockGetInfoAsync.mockResolvedValue({ exists: false });
		mockMoveAsync.mockResolvedValue(undefined);
		require('expo-file-system/legacy').copyAsync.mockResolvedValue(undefined);
		mockGetThumbnailAsync.mockImplementation(() => Promise.resolve({ uri: 'file:///cache/frame.jpg' }));
	});

	it('saves the picked video frame for the cached copy and keeps showing the same frame file', async () => {
		const pickedVideo = 'file:///picker/clip.mp4';
		const pickedFrame = await loadThumbnail(pickedVideo);
		mockGetThumbnailAsync.mockClear();

		await videoThumbnail.copyVideoThumbnail(pickedVideo, VIDEO_A);

		expect(require('expo-file-system/legacy').copyAsync).toHaveBeenCalledWith({
			from: pickedFrame,
			to: `${VIDEO_A}.thumbnail.jpg`
		});
		expect(videoThumbnail.getCachedVideoThumbnail(VIDEO_A)).toBe(pickedFrame);
		expect(mockGetThumbnailAsync).not.toHaveBeenCalled();
	});

	it('extracts the frame again when the system deleted the saved frame file', async () => {
		const frame = await loadThumbnail(VIDEO_A);
		mockDeletedFiles.add(frame as string);
		mockGetThumbnailAsync.mockClear();

		await expect(loadThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);

		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(1);
	});

	it('shows no frame while it extracts a deleted frame again, then shows the new file', async () => {
		const frame = await loadThumbnail(VIDEO_A);
		mockDeletedFiles.add(frame as string);
		const extraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(extraction.promise);
		const listener = jest.fn();
		videoThumbnail.subscribeToVideoThumbnails(listener);

		const loading = videoThumbnail.loadVideoThumbnail(VIDEO_A);
		expect(videoThumbnail.getCachedVideoThumbnail(VIDEO_A)).toBeNull();
		expect(listener).toHaveBeenCalled();
		mockDeletedFiles.delete(frame as string);
		extraction.resolve({ uri: 'file:///cache/frame.jpg' });
		await loading;

		expect(videoThumbnail.getCachedVideoThumbnail(VIDEO_A)).toBe(frame);
	});

	it('copies no frame for the sent video when the system deleted the picked frame file', async () => {
		const pickedVideo = 'file:///picker/clip.mp4';
		const pickedFrame = await loadThumbnail(pickedVideo);
		mockDeletedFiles.add(pickedFrame as string);

		await videoThumbnail.copyVideoThumbnail(pickedVideo, VIDEO_A);

		expect(require('expo-file-system/legacy').copyAsync).not.toHaveBeenCalled();
		expect(videoThumbnail.getCachedVideoThumbnail(VIDEO_A)).toBeNull();
	});

	it('copies no frame when the picked video has none yet', async () => {
		await videoThumbnail.copyVideoThumbnail('file:///picker/clip.mp4', VIDEO_A);

		expect(require('expo-file-system/legacy').copyAsync).not.toHaveBeenCalled();
		expect(videoThumbnail.getCachedVideoThumbnail(VIDEO_A)).toBeNull();
	});

	it('drops a copied frame when Clear cache runs during the copy', async () => {
		await loadThumbnail('file:///picker/clip.mp4');
		const copy = deferred<void>();
		require('expo-file-system/legacy').copyAsync.mockReturnValueOnce(copy.promise);

		const copying = videoThumbnail.copyVideoThumbnail('file:///picker/clip.mp4', VIDEO_A);
		videoThumbnail.resetVideoThumbnails();
		copy.resolve();
		await copying;

		expect(videoThumbnail.getCachedVideoThumbnail(VIDEO_A)).toBeNull();
	});

	it('reuses the thumbnail on disk without extracting a frame', async () => {
		mockGetInfoAsync.mockResolvedValue({ exists: true });
		await expect(loadThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);
		expect(mockGetThumbnailAsync).not.toHaveBeenCalled();
	});

	it('extracts once from the local file and moves the frame to the cache path', async () => {
		const { getCachedVideoThumbnail } = videoThumbnail;

		await expect(loadThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);

		expect(mockGetThumbnailAsync).toHaveBeenCalledWith(VIDEO_A, expect.objectContaining({ time: 0 }));
		expect(mockMoveAsync).toHaveBeenCalledWith({ from: expect.any(String), to: `${VIDEO_A}.thumbnail.jpg` });
		expect(getCachedVideoThumbnail(VIDEO_A)).toBe(`${VIDEO_A}.thumbnail.jpg`);
	});

	it('keeps the frame of a video the app may not write beside in the cache directory', async () => {
		const pickedVideo = 'file:///tmp/picker/picked.mp4';
		const thumbnailPath = expect.stringMatching(/^file:\/\/\/cache\/[0-9a-f]{64}\.thumbnail\.jpg$/);

		await expect(loadThumbnail(pickedVideo)).resolves.toEqual(thumbnailPath);

		expect(mockMoveAsync).toHaveBeenCalledWith({ from: expect.any(String), to: thumbnailPath });
	});

	it('gives same-named videos from different folders their own cached frame', async () => {
		const first = await loadThumbnail('file:///tmp/folder-a/video.mp4');
		const second = await loadThumbnail('file:///tmp/folder-b/video.mp4');

		expect(first).not.toBe(second);
	});

	it('checks the disk and extracts once for concurrent and later callers', async () => {
		const { loadVideoThumbnail } = videoThumbnail;

		const first = loadVideoThumbnail(VIDEO_A);
		const second = loadVideoThumbnail(VIDEO_A);
		await Promise.all([first, second]);
		await loadVideoThumbnail(VIDEO_A);

		expect(mockGetInfoAsync).toHaveBeenCalledTimes(2);
		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(1);
	});

	it('lets a second caller wait until the frame of a pending extraction is ready', async () => {
		const extraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(extraction.promise);
		videoThumbnail.loadVideoThumbnail(VIDEO_A);
		let isSecondCallerDone = false;

		const second = videoThumbnail.loadVideoThumbnail(VIDEO_A).then(() => {
			isSecondCallerDone = true;
		});
		await Promise.resolve();
		expect(isSecondCallerDone).toBe(false);
		extraction.resolve({ uri: 'file:///cache/frame.jpg' });
		await second;

		expect(videoThumbnail.getCachedVideoThumbnail(VIDEO_A)).toBe(`${VIDEO_A}.thumbnail.jpg`);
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

	it('extracts the most recently requested video next', async () => {
		const firstExtraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(firstExtraction.promise);
		const { loadVideoThumbnail } = videoThumbnail;

		const first = loadVideoThumbnail(VIDEO_A);
		await new Promise(setImmediate);
		const older = loadVideoThumbnail(VIDEO_B);
		await new Promise(setImmediate);
		const newer = loadVideoThumbnail(VIDEO_C);
		await new Promise(setImmediate);

		firstExtraction.resolve({ uri: 'file:///cache/a.jpg' });
		await Promise.all([first, older, newer]);

		expect(mockGetThumbnailAsync.mock.calls.map(([videoUri]) => videoUri)).toEqual([VIDEO_A, VIDEO_C, VIDEO_B]);
	});

	it('extracts a video whose message is on screen before newer requests whose messages are not', async () => {
		const firstExtraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(firstExtraction.promise);
		const { loadVideoThumbnail } = videoThumbnail;
		const isOffScreen = () => false;

		const first = loadVideoThumbnail(VIDEO_A, isOffScreen);
		await new Promise(setImmediate);
		const onScreen = loadVideoThumbnail(VIDEO_B, () => true);
		await new Promise(setImmediate);
		const newerOffScreen = loadVideoThumbnail(VIDEO_C, isOffScreen);
		await new Promise(setImmediate);

		firstExtraction.resolve({ uri: 'file:///cache/a.jpg' });
		await Promise.all([first, onScreen, newerOffScreen]);

		expect(mockGetThumbnailAsync.mock.calls.map(([videoUri]) => videoUri)).toEqual([VIDEO_A, VIDEO_B, VIDEO_C]);
	});

	it('extracts a queued video first once a caller that is shown first joins its request', async () => {
		const firstExtraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(firstExtraction.promise);
		const { loadVideoThumbnail } = videoThumbnail;
		const isOffScreen = () => false;

		const first = loadVideoThumbnail(VIDEO_A, isOffScreen);
		await new Promise(setImmediate);
		const offScreenRow = loadVideoThumbnail(VIDEO_B, isOffScreen);
		await new Promise(setImmediate);
		const newerOffScreen = loadVideoThumbnail(VIDEO_C, isOffScreen);
		await new Promise(setImmediate);
		const upload = loadVideoThumbnail(VIDEO_B, () => true);

		firstExtraction.resolve({ uri: 'file:///cache/a.jpg' });
		await Promise.all([first, offScreenRow, newerOffScreen, upload]);

		expect(mockGetThumbnailAsync.mock.calls.map(([videoUri]) => videoUri)).toEqual([VIDEO_A, VIDEO_B, VIDEO_C]);
	});

	it('checks whether a message is on screen when its extraction is picked, not when it is requested', async () => {
		const firstExtraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(firstExtraction.promise);
		const { loadVideoThumbnail } = videoThumbnail;
		let isBOnScreen = false;

		const first = loadVideoThumbnail(VIDEO_A);
		await new Promise(setImmediate);
		const scrolledIntoView = loadVideoThumbnail(VIDEO_B, () => isBOnScreen);
		await new Promise(setImmediate);
		const newer = loadVideoThumbnail(VIDEO_C);
		await new Promise(setImmediate);

		isBOnScreen = true;
		firstExtraction.resolve({ uri: 'file:///cache/a.jpg' });
		await Promise.all([first, scrolledIntoView, newer]);

		expect(mockGetThumbnailAsync.mock.calls.map(([videoUri]) => videoUri)).toEqual([VIDEO_A, VIDEO_B, VIDEO_C]);
	});

	it('shows no thumbnail after a failure, does not retry while the video is unchanged, and keeps the queue going', async () => {
		mockGetThumbnailAsync.mockRejectedValueOnce(new Error('unsupported'));
		const { getCachedVideoThumbnail } = videoThumbnail;

		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();
		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();
		await expect(loadThumbnail(VIDEO_B)).resolves.toBe(`${VIDEO_B}.thumbnail.jpg`);

		expect(getCachedVideoThumbnail(VIDEO_A)).toBeNull();
		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(2);
	});

	it('retries a failed video once its file has grown, as when a partial download completes', async () => {
		const videoSize = { current: 100 };
		mockGetInfoAsync.mockImplementation((uri: string) =>
			Promise.resolve(uri === VIDEO_A ? { exists: true, size: videoSize.current } : { exists: false })
		);
		mockGetThumbnailAsync.mockRejectedValueOnce(new Error('truncated'));
		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();
		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();
		videoSize.current = 500;
		await expect(loadThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);

		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(2);
	});

	it('retries a video whose download finished while the extraction of its partial file failed', async () => {
		const videoSize = { current: 100 };
		mockGetInfoAsync.mockImplementation((uri: string) =>
			Promise.resolve(uri === VIDEO_A ? { exists: true, size: videoSize.current } : { exists: false })
		);
		mockGetThumbnailAsync.mockImplementationOnce(() => {
			videoSize.current = 500;
			return Promise.reject(new Error('truncated'));
		});
		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();
		await expect(loadThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);
	});

	it('does not extract a video again when its download finished while it waited for the extraction queue', async () => {
		const videoSize = { current: 100 };
		mockGetInfoAsync.mockImplementation((uri: string) =>
			Promise.resolve(uri === VIDEO_A ? { exists: true, size: videoSize.current } : { exists: false })
		);
		const extractionAhead = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockImplementation((uri: string) =>
			uri === VIDEO_B ? extractionAhead.promise : Promise.reject(new Error('unsupported'))
		);
		const { loadVideoThumbnail } = videoThumbnail;

		const requestAhead = loadVideoThumbnail(VIDEO_B);
		const request = loadVideoThumbnail(VIDEO_A);
		await new Promise(setImmediate);
		videoSize.current = 500;
		extractionAhead.resolve({ uri: 'file:///cache/b.jpg' });
		await Promise.all([requestAhead, request]);
		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();

		expect(mockGetThumbnailAsync.mock.calls.filter(([uri]) => uri === VIDEO_A)).toHaveLength(1);
	});

	it('retries a failed video decrypted in place to the same size', async () => {
		const videoVersion = { size: 100, modificationTime: 1 };
		mockGetInfoAsync.mockImplementation((uri: string) =>
			Promise.resolve(uri === VIDEO_A ? { exists: true, ...videoVersion } : { exists: false })
		);
		mockGetThumbnailAsync.mockRejectedValueOnce(new Error('encrypted'));
		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();
		await expect(loadThumbnail(VIDEO_A)).resolves.toBeNull();
		videoVersion.modificationTime = 2;
		await expect(loadThumbnail(VIDEO_A)).resolves.toBe(`${VIDEO_A}.thumbnail.jpg`);

		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(2);
	});

	it('does not extract an unchanged video again when reading its size fails', async () => {
		mockGetInfoAsync.mockImplementation((uri: string) =>
			Promise.resolve(uri === VIDEO_A ? { exists: true, size: 100 } : { exists: false })
		);
		mockGetThumbnailAsync.mockRejectedValueOnce(new Error('unsupported'));
		const { loadVideoThumbnail } = videoThumbnail;

		await loadVideoThumbnail(VIDEO_A);
		mockGetInfoAsync.mockRejectedValueOnce(new Error('io'));
		await loadVideoThumbnail(VIDEO_A);
		await loadVideoThumbnail(VIDEO_A);

		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(1);
	});

	it('forgets thumbnails on reset and drops results of requests started before it', async () => {
		const { loadVideoThumbnail, getCachedVideoThumbnail, resetVideoThumbnails } = videoThumbnail;
		await loadVideoThumbnail(VIDEO_B);
		const extraction = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(extraction.promise);
		const staleRequest = loadVideoThumbnail(VIDEO_A);
		await new Promise(process.nextTick);
		resetVideoThumbnails();
		extraction.resolve({ uri: 'file:///cache/a.jpg' });

		await staleRequest;
		expect(getCachedVideoThumbnail(VIDEO_A)).toBeNull();
		expect(getCachedVideoThumbnail(VIDEO_B)).toBeNull();
	});

	it('skips extractions queued before a reset', async () => {
		const { loadVideoThumbnail, resetVideoThumbnails } = videoThumbnail;
		const extractionAhead = deferred<{ uri: string }>();
		mockGetThumbnailAsync.mockReturnValueOnce(extractionAhead.promise);
		const requestAhead = loadVideoThumbnail(VIDEO_A);
		const queuedRequest = loadVideoThumbnail(VIDEO_B);
		await new Promise(setImmediate);
		resetVideoThumbnails();
		extractionAhead.resolve({ uri: 'file:///cache/a.jpg' });
		await Promise.all([requestAhead, queuedRequest]);

		expect(mockGetThumbnailAsync).toHaveBeenCalledTimes(1);
		await expect(loadThumbnail(VIDEO_B)).resolves.toBe(`${VIDEO_B}.thumbnail.jpg`);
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
