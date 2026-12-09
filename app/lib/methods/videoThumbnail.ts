import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { sha256 } from 'js-sha256';

import log from './helpers/log';

const THUMBNAIL_QUALITY = 0.7;

type TVideoVersion = { size: number; modificationTime: number } | null;

type TFailedEntry = { state: 'failed'; videoVersion: TVideoVersion };

type TSettledEntry = { state: 'ready'; uri: string } | TFailedEntry;

type TPendingEntry = { state: 'pending'; settled: Promise<void>; onScreenChecks: (() => boolean)[] };

type TThumbnailEntry = TPendingEntry | TSettledEntry;

type TWaitingExtraction = { start: () => void; isOnScreen: () => boolean };

const entries = new Map<string, TThumbnailEntry>();
const listeners = new Set<() => void>();
const waitingExtractions: TWaitingExtraction[] = [];
let isExtracting = false;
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

const isNotOnScreen = () => false;

const findNextExtractionIndex = () => {
	for (let index = waitingExtractions.length - 1; index >= 0; index -= 1) {
		if (waitingExtractions[index].isOnScreen()) {
			return index;
		}
	}
	return waitingExtractions.length - 1;
};

const startNextExtraction = () => {
	const [next] = waitingExtractions.splice(findNextExtractionIndex(), 1);
	isExtracting = !!next;
	next?.start();
};

const runOnScreenFirst = <T>(task: () => Promise<T>, isOnScreen: () => boolean): Promise<T> =>
	new Promise<T>((resolve, reject) => {
		waitingExtractions.push({
			start: () => {
				Promise.resolve().then(task).then(resolve, reject).finally(startNextExtraction);
			},
			isOnScreen
		});
		if (!isExtracting) {
			startNextExtraction();
		}
	});

const isWritableDirectory = (videoUri: string) =>
	[FileSystem.documentDirectory, FileSystem.cacheDirectory].some(directory => directory && videoUri.startsWith(directory));

const getVideoThumbnailPath = (videoUri: string) =>
	isWritableDirectory(videoUri) ? `${videoUri}.thumbnail.jpg` : `${FileSystem.cacheDirectory}${sha256(videoUri)}.thumbnail.jpg`;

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

const resolveThumbnail = async (
	videoUri: string,
	isCurrentRequest: () => boolean,
	isOnScreen: () => boolean,
	previousFailure?: TFailedEntry
): Promise<TSettledEntry | null> => {
	if (previousFailure && isSameVideoVersion(await getVideoVersion(videoUri), previousFailure.videoVersion)) {
		return previousFailure;
	}
	const thumbnailPath = getVideoThumbnailPath(videoUri);
	const cached = await FileSystem.getInfoAsync(thumbnailPath);
	if (cached.exists) {
		return { state: 'ready', uri: thumbnailPath };
	}
	return runOnScreenFirst(
		() => (isCurrentRequest() ? extractThumbnail(videoUri, thumbnailPath) : Promise.resolve(null)),
		isOnScreen
	);
};

const isFrameOnDisk = (frameUri: string) => new File(frameUri).exists;

export const copyVideoThumbnail = async (fromVideoUri: string, toVideoUri: string): Promise<void> => {
	const source = entries.get(fromVideoUri);
	if (source?.state !== 'ready' || !isFrameOnDisk(source.uri) || entries.has(toVideoUri)) {
		return;
	}
	const requestGeneration = cacheGeneration;
	const thumbnailPath = getVideoThumbnailPath(toVideoUri);
	await FileSystem.copyAsync({ from: source.uri, to: thumbnailPath });
	if (requestGeneration === cacheGeneration && !entries.has(toVideoUri)) {
		setEntry(toVideoUri, { state: 'ready', uri: source.uri });
	}
};

export const getCachedVideoThumbnail = (videoUri: string): string | null => {
	const entry = entries.get(videoUri);
	return entry?.state === 'ready' ? entry.uri : null;
};

export const loadVideoThumbnail = (videoUri: string, isOnScreen: () => boolean = isNotOnScreen): Promise<void> => {
	const entry = entries.get(videoUri);
	if (entry?.state === 'ready' && isFrameOnDisk(entry.uri)) {
		return Promise.resolve();
	}
	if (entry?.state === 'pending') {
		entry.onScreenChecks.push(isOnScreen);
		return entry.settled;
	}

	const requestGeneration = cacheGeneration;
	const isCurrentRequest = () => requestGeneration === cacheGeneration;
	const onScreenChecks = [isOnScreen];
	const isAnyRequesterOnScreen = () => onScreenChecks.some(check => check());
	const previousFailure = entry?.state === 'failed' ? entry : undefined;
	const settled = resolveThumbnail(videoUri, isCurrentRequest, isAnyRequesterOnScreen, previousFailure)
		.catch((error): TSettledEntry => {
			log(error);
			return previousFailure ?? { state: 'failed', videoVersion: null };
		})
		.then(settledEntry => {
			if (settledEntry && isCurrentRequest()) {
				setEntry(videoUri, settledEntry);
			}
		});
	const pendingEntry: TPendingEntry = { state: 'pending', settled, onScreenChecks };
	if (entry?.state === 'ready') {
		setEntry(videoUri, pendingEntry);
	} else {
		entries.set(videoUri, pendingEntry);
	}
	return settled;
};
