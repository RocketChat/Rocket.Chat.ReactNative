import * as FileSystem from 'expo-file-system/legacy';
import { getThumbnailAsync } from 'expo-video-thumbnails';

import log from './helpers/log';

const THUMBNAIL_QUALITY = 0.7;

type TThumbnailEntry =
	| { state: 'pending'; request: Promise<string | null> }
	| { state: 'ready'; uri: string }
	| { state: 'failed' };

const entries = new Map<string, TThumbnailEntry>();
const listeners = new Set<() => void>();
let extractionQueueTail: Promise<unknown> = Promise.resolve();

const setEntry = (videoUri: string, entry: TThumbnailEntry) => {
	entries.set(videoUri, entry);
	listeners.forEach(listener => listener());
};

export const subscribeToVideoThumbnails = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

const runSerially = <T>(task: () => Promise<T>): Promise<T> => {
	const run = extractionQueueTail.then(task);
	extractionQueueTail = run.catch(() => undefined);
	return run;
};

export const getVideoThumbnailPath = (videoUri: string) => `${videoUri.split('?')[0]}.thumbnail.jpg`;

const extractThumbnail = async (videoUri: string, thumbnailPath: string) => {
	const { uri } = await getThumbnailAsync(videoUri, { time: 0, quality: THUMBNAIL_QUALITY });
	await FileSystem.moveAsync({ from: uri, to: thumbnailPath });
	return thumbnailPath;
};

const resolveThumbnail = async (videoUri: string) => {
	const thumbnailPath = getVideoThumbnailPath(videoUri);
	const cached = await FileSystem.getInfoAsync(thumbnailPath);
	if (cached.exists) {
		return thumbnailPath;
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
	if (entry?.state === 'failed') {
		return Promise.resolve(null);
	}
	if (entry?.state === 'pending') {
		return entry.request;
	}

	const request = resolveThumbnail(videoUri).then(
		uri => {
			setEntry(videoUri, { state: 'ready', uri });
			return uri;
		},
		error => {
			log(error);
			setEntry(videoUri, { state: 'failed' });
			return null;
		}
	);
	entries.set(videoUri, { state: 'pending', request });
	return request;
};
