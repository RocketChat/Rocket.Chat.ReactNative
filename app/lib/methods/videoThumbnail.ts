import * as FileSystem from 'expo-file-system/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';

import log from './helpers/log';

const THUMBNAIL_QUALITY = 0.7;

type TVideoVersion = { size: number; modificationTime: number } | null;

type TFailedEntry = { state: 'failed'; videoVersion: TVideoVersion };

type TSettledEntry = { state: 'ready'; uri: string } | TFailedEntry;

type TThumbnailEntry = { state: 'pending'; request: Promise<string | null> } | TSettledEntry;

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

const getVideoThumbnailPath = (videoUri: string) => `${videoUri}.thumbnail.jpg`;

const getVideoVersion = async (videoUri: string): Promise<TVideoVersion> => {
	const video = await FileSystem.getInfoAsync(videoUri);
	return video.exists ? { size: video.size, modificationTime: video.modificationTime } : null;
};

const isSameVideoVersion = (first: TVideoVersion, second: TVideoVersion) =>
	first?.size === second?.size && first?.modificationTime === second?.modificationTime;

const extractThumbnail = async (videoUri: string, thumbnailPath: string): Promise<TSettledEntry> => {
	const videoVersion = await getVideoVersion(videoUri);
	try {
		const { uri } = await getThumbnailAsync(videoUri, { time: 0, quality: THUMBNAIL_QUALITY });
		await FileSystem.moveAsync({ from: uri, to: thumbnailPath });
		return { state: 'ready', uri: thumbnailPath };
	} catch (error) {
		log(error);
		return { state: 'failed', videoVersion };
	}
};

const resolveThumbnail = async (videoUri: string, previousFailure?: TFailedEntry): Promise<TSettledEntry> => {
	if (previousFailure && isSameVideoVersion(await getVideoVersion(videoUri), previousFailure.videoVersion)) {
		return previousFailure;
	}
	const thumbnailPath = getVideoThumbnailPath(videoUri);
	const cached = await FileSystem.getInfoAsync(thumbnailPath);
	if (cached.exists) {
		return { state: 'ready', uri: thumbnailPath };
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
		.catch((error): TSettledEntry => {
			log(error);
			return entry ?? { state: 'failed', videoVersion: null };
		})
		.then(settled => {
			if (requestGeneration !== cacheGeneration) {
				return null;
			}
			setEntry(videoUri, settled);
			return settled.state === 'ready' ? settled.uri : null;
		});
	entries.set(videoUri, { state: 'pending', request });
	return request;
};
