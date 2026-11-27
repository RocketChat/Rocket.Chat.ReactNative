import * as FileSystem from 'expo-file-system/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';

import log from './helpers/log';

const THUMBNAIL_QUALITY = 0.7;

type TVideoSize = number | null;

type TThumbnailEntry =
	| { state: 'pending'; request: Promise<string | null> }
	| { state: 'ready'; uri: string }
	| { state: 'failed'; videoSize: TVideoSize };

type TThumbnailResult = { uri: string } | { failedVideoSize: TVideoSize };

const entries = new Map<string, TThumbnailEntry>();
const listeners = new Set<() => void>();
let extractionQueueTail: Promise<unknown> = Promise.resolve();
let cacheGeneration = 0;

const notifyListeners = () => listeners.forEach(listener => listener());

const setEntry = (videoUri: string, entry: TThumbnailEntry) => {
	entries.set(videoUri, entry);
	notifyListeners();
};

export const subscribeToVideoThumbnails = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const resetVideoThumbnails = () => {
	cacheGeneration += 1;
	entries.clear();
	notifyListeners();
};

const runSerially = <T>(task: () => Promise<T>): Promise<T> => {
	const run = extractionQueueTail.then(task);
	extractionQueueTail = run.catch(() => undefined);
	return run;
};

export const getVideoThumbnailPath = (videoUri: string) => `${videoUri}.thumbnail.jpg`;

const getVideoSize = async (videoUri: string): Promise<TVideoSize> => {
	const video = await FileSystem.getInfoAsync(videoUri);
	return video.exists ? video.size : null;
};

const isUnchangedSinceFailure = (videoSize: TVideoSize, previousFailure?: { videoSize: TVideoSize }) =>
	previousFailure !== undefined && videoSize === previousFailure.videoSize;

const extractThumbnail = async (videoUri: string, thumbnailPath: string): Promise<TThumbnailResult> => {
	const videoSize = await getVideoSize(videoUri);
	try {
		const { uri } = await getThumbnailAsync(videoUri, { time: 0, quality: THUMBNAIL_QUALITY });
		await FileSystem.moveAsync({ from: uri, to: thumbnailPath });
		return { uri: thumbnailPath };
	} catch (error) {
		log(error);
		return { failedVideoSize: videoSize };
	}
};

const resolveThumbnail = async (videoUri: string, previousFailure?: { videoSize: TVideoSize }): Promise<TThumbnailResult> => {
	if (isUnchangedSinceFailure(await getVideoSize(videoUri), previousFailure)) {
		return { failedVideoSize: previousFailure?.videoSize ?? null };
	}
	const thumbnailPath = getVideoThumbnailPath(videoUri);
	const cached = await FileSystem.getInfoAsync(thumbnailPath);
	if (cached.exists) {
		return { uri: thumbnailPath };
	}
	return runSerially(() => extractThumbnail(videoUri, thumbnailPath));
};

export const getCachedVideoThumbnail = (videoUri: string): string | null => {
	const entry = entries.get(videoUri);
	return entry?.state === 'ready' ? entry.uri : null;
};

export const loadVideoThumbnail = (videoUri: string): Promise<string | null> => {
	const entry = entries.get(videoUri);
	if (entry?.state === 'ready') {
		return Promise.resolve(entry.uri);
	}
	if (entry?.state === 'pending') {
		return entry.request;
	}

	const requestGeneration = cacheGeneration;
	const request = resolveThumbnail(videoUri, entry)
		.catch((error): TThumbnailResult => {
			log(error);
			return { failedVideoSize: entry?.state === 'failed' ? entry.videoSize : null };
		})
		.then(result => {
			if (requestGeneration !== cacheGeneration) {
				return null;
			}
			if ('uri' in result) {
				setEntry(videoUri, { state: 'ready', uri: result.uri });
				return result.uri;
			}
			setEntry(videoUri, { state: 'failed', videoSize: result.failedVideoSize });
			return null;
		});
	entries.set(videoUri, { state: 'pending', request });
	return request;
};
