type Video = 'v1' | 'v2';
type Request = 'v1x' | 'v1y' | 'v2x' | 'v2y';
type DownloadStatus = 'notDownloaded' | 'loading' | 'downloaded';
type VideoType = 'video/mp4' | 'video/webm' | 'none';
type EntryState = 'none' | 'pending' | 'ready' | 'failed';
type VideoVersion = 'null' | 'partial' | 'encrypted' | 'complete';
type PreviousFailure = VideoVersion | 'noFailure';
type RequestOutcome = 'open' | 'uri' | 'null' | 'rejected';
type RequestStage = 'idle' | 'versionCheck' | 'diskCheck' | 'queued' | 'extracting';
type QueueTail = 'resolved' | 'rejected';
type DiskCheckOutcome = 'exists' | 'missing' | 'rejects';
type VersionReadOutcome = 'reads' | 'rejects';
type ExtractionOutcome = 'saved' | 'thumbnailRejects' | 'moveRejects';
type VideoFile = 'absent' | 'partial' | 'encrypted' | 'complete';

const CODE_2024: number = 0;
const MAX_EFFECTS = 3;

let status!: Record<Video, DownloadStatus>;
let encrypted!: Record<Video, boolean>;
let underDocumentDirectory!: Record<Video, boolean>;
let videoType!: Record<Video, VideoType>;
let videoFile!: Record<Video, VideoFile>;
let downloading!: Record<Video, boolean>;
let thumbnailOnDisk!: Record<Video, boolean>;
let cacheCleared = false;

let effectsRun = 0;
let cacheGeneration = 0;
let entries: Record<Video, EntryState> = { v1: 'none', v2: 'none' };
let failedVideoVersion: Record<Video, VideoVersion> = { v1: 'null', v2: 'null' };
let pendingRequest: Record<Video, Request> = { v1: 'v1x', v2: 'v2x' };
let stage: Record<Request, RequestStage> = { v1x: 'idle', v1y: 'idle', v2x: 'idle', v2y: 'idle' };
let requestGeneration: Record<Request, number> = { v1x: 0, v1y: 0, v2x: 0, v2y: 0 };
let previousFailure: Record<Request, PreviousFailure> = {
	v1x: 'noFailure',
	v1y: 'noFailure',
	v2x: 'noFailure',
	v2y: 'noFailure'
};
let requestVideoVersion: Record<Request, VideoVersion> = { v1x: 'null', v1y: 'null', v2x: 'null', v2y: 'null' };
let extractionVideoVersion: Record<Request, VideoVersion> = { v1x: 'null', v1y: 'null', v2x: 'null', v2y: 'null' };
let requestOutcome: Record<Request, RequestOutcome> = { v1x: 'open', v1y: 'open', v2x: 'open', v2y: 'open' };
let waitingCallers: Record<Request, number> = { v1x: 0, v1y: 0, v2x: 0, v2y: 0 };
let queue: Request[] = [];
let running: Request[] = [];
let extractionQueueTail: QueueTail = 'resolved';

let eligibleWhenRequested: Record<Request, boolean> = { v1x: true, v1y: true, v2x: true, v2y: true };
let ownError: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
let frameTriedOnCurrentFile: Record<Video, boolean> = { v1: false, v2: false };
let currentRequestExtractedCurrentFile: Record<Video, boolean> = { v1: false, v2: false };
let owedCompleteFileThumbnail: Record<Video, boolean> = { v1: false, v2: false };
let extractedSameVersionTwice = false;
let callersGotRejection = false;
let failedWithoutOwnError = false;
let completeFileLeftWithoutThumbnail = false;
let extractedIneligible = false;

const videoOf = (r: Request): Video => (r === 'v1x' || r === 'v1y' ? 'v1' : 'v2');
const firstSlot = (v: Video): Request => (v === 'v1' ? 'v1x' : 'v2x');
const secondSlot = (v: Video): Request => (v === 'v1' ? 'v1y' : 'v2y');
const freeSlot = (v: Video): Request => (stage[firstSlot(v)] === 'idle' ? firstSlot(v) : secondSlot(v));

const isCurrentRequest = (r: Request) => requestGeneration[r] === cacheGeneration;

const getVideoVersion = (v: Video): VideoVersion => (videoFile[v] === 'absent' ? 'null' : videoFile[v]);

const isSameVideoVersion = (first: VideoVersion, second: PreviousFailure) => first === second;

const isPlayable = (v: Video) => videoType[v] === 'none' || videoType[v] === 'video/mp4';

const getThumbnailSource = (v: Video) =>
	underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);

const isEligible = (v: Video) =>
	videoFile[v] !== 'absent' && !encrypted[v] && underDocumentDirectory[v] && videoType[v] !== 'video/webm';

/** @initially */
export const consistentStart = () =>
	(status.v1 === 'loading') === downloading.v1 &&
	(status.v2 === 'loading') === downloading.v2 &&
	(!downloading.v1 || videoFile.v1 === 'partial') &&
	(!downloading.v2 || videoFile.v2 === 'partial') &&
	(status.v1 !== 'downloaded' || videoFile.v1 === (encrypted.v1 ? 'encrypted' : 'complete')) &&
	(status.v2 !== 'downloaded' || videoFile.v2 === (encrypted.v2 ? 'encrypted' : 'complete')) &&
	(videoFile.v1 !== 'encrypted' || encrypted.v1) &&
	(videoFile.v2 !== 'encrypted' || encrypted.v2) &&
	(!thumbnailOnDisk.v1 || videoFile.v1 === 'complete') &&
	(!thumbnailOnDisk.v2 || videoFile.v2 === 'complete');

const changeVideoFile = (v: Video, file: VideoFile) => {
	if (videoFile[v] === file) return;
	videoFile[v] = file;
	frameTriedOnCurrentFile[v] = false;
	currentRequestExtractedCurrentFile[v] = false;
};

const settleRequest = (r: Request, outcome: RequestOutcome, version: VideoVersion) => {
	const v = videoOf(r);
	if (outcome === 'rejected') {
		callersGotRejection = callersGotRejection || waitingCallers[r] > 0;
		requestOutcome[r] = 'rejected';
	} else if (isCurrentRequest(r) && outcome === 'uri') {
		entries[v] = 'ready';
		failedVideoVersion[v] = 'null';
		owedCompleteFileThumbnail[v] = false;
	} else if (isCurrentRequest(r)) {
		entries[v] = 'failed';
		failedVideoVersion[v] = version;
		failedWithoutOwnError = failedWithoutOwnError || !ownError[r];
		completeFileLeftWithoutThumbnail = completeFileLeftWithoutThumbnail || owedCompleteFileThumbnail[v];
	}
	waitingCallers[r] = 0;
	stage[r] = 'idle';
	requestGeneration[r] = 0;
	previousFailure[r] = 'noFailure';
	requestVideoVersion[r] = 'null';
	extractionVideoVersion[r] = 'null';
	eligibleWhenRequested[r] = true;
	ownError[r] = false;
	if (entries[v] !== 'pending') {
		pendingRequest[v] = firstSlot(v);
	}
};

const outerCatchFailureVersion = (r: Request): VideoVersion => (previousFailure[r] === 'noFailure' ? 'null' : previousFailure[r]);

const failOnOwnReadError = (r: Request) => {
	ownError[r] = true;
	owedCompleteFileThumbnail[videoOf(r)] = false;
	settleRequest(r, 'null', outerCatchFailureVersion(r));
};

const getThumbnailAsync = (r: Request) => {
	const v = videoOf(r);
	if (requestGeneration[r] === cacheGeneration) {
		extractedSameVersionTwice = extractedSameVersionTwice || currentRequestExtractedCurrentFile[v];
		currentRequestExtractedCurrentFile[v] = true;
	}
	frameTriedOnCurrentFile[v] = true;
	owedCompleteFileThumbnail[v] = owedCompleteFileThumbnail[v] && videoFile[v] !== 'complete';
	if (CODE_2024 === 1 ? !isEligible(v) : !eligibleWhenRequested[r]) {
		extractedIneligible = true;
	}
	stage[r] = 'extracting';
	running.push(r);
};

const loadVideoThumbnail = (v: Video) => {
	if (entries[v] === 'ready') {
		return;
	}
	if (entries[v] === 'pending') {
		if (requestOutcome[pendingRequest[v]] === 'rejected') {
			callersGotRejection = true;
		}
		if (requestOutcome[pendingRequest[v]] === 'open') {
			waitingCallers[pendingRequest[v]] += 1;
		}
		return;
	}
	const r = freeSlot(v);
	if (stage[r] !== 'idle') return;
	requestGeneration[r] = cacheGeneration;
	previousFailure[r] = entries[v] === 'failed' ? failedVideoVersion[v] : 'noFailure';
	stage[r] = entries[v] === 'failed' ? 'versionCheck' : 'diskCheck';
	eligibleWhenRequested[r] = isEligible(v);
	ownError[r] = false;
	requestOutcome[r] = 'open';
	waitingCallers[r] = 1;
	failedVideoVersion[v] = 'null';
	entries[v] = 'pending';
	pendingRequest[v] = r;
};

export const thumbnailEffectRuns = (v: Video) => {
	if (effectsRun >= MAX_EFFECTS) return;
	effectsRun += 1;
	if (CODE_2024 === 1) {
		if (stage[freeSlot(v)] === 'idle') {
			getThumbnailAsync(freeSlot(v));
		}
	} else if (getThumbnailSource(v)) {
		if (entries[v] === 'failed' && videoFile[v] === 'complete' && !frameTriedOnCurrentFile[v]) {
			owedCompleteFileThumbnail[v] = true;
		}
		loadVideoThumbnail(v);
		completeFileLeftWithoutThumbnail =
			completeFileLeftWithoutThumbnail || (owedCompleteFileThumbnail[v] && entries[v] !== 'pending');
	}
};

export const downloadStarts = (v: Video) => {
	if (status[v] !== 'notDownloaded' || downloading[v]) return;
	status[v] = 'loading';
	downloading[v] = true;
	videoFile[v] = 'partial';
	frameTriedOnCurrentFile[v] = false;
	currentRequestExtractedCurrentFile[v] = false;
};

export const downloadCancelled = (v: Video) => {
	if (!downloading[v]) return;
	downloading[v] = false;
	if (status[v] === 'loading') {
		status[v] = 'notDownloaded';
	}
};

export const downloadFinishes = (v: Video) => {
	if (!downloading[v]) return;
	downloading[v] = false;
	changeVideoFile(v, encrypted[v] ? 'encrypted' : 'complete');
	status[v] = 'downloaded';
	underDocumentDirectory[v] = true;
};

export const messageRemountsOnCachedFile = (v: Video) => {
	if (videoFile[v] === 'absent' || encrypted[v]) return;
	if (status[v] === 'downloaded' && underDocumentDirectory[v]) return;
	status[v] = 'downloaded';
	underDocumentDirectory[v] = true;
};

const resetVideoThumbnails = () => {
	cacheGeneration += 1;
	entries = { v1: 'none', v2: 'none' };
	failedVideoVersion = { v1: 'null', v2: 'null' };
	pendingRequest = { v1: 'v1x', v2: 'v2x' };
};

export const mediaCacheCleared = () => {
	if (cacheCleared) return;
	cacheCleared = true;
	changeVideoFile('v1', 'absent');
	changeVideoFile('v2', 'absent');
	thumbnailOnDisk = { v1: false, v2: false };
	downloading = { v1: false, v2: false };
	status = { v1: 'notDownloaded', v2: 'notDownloaded' };
	underDocumentDirectory = { v1: false, v2: false };
	owedCompleteFileThumbnail = { v1: false, v2: false };
	resetVideoThumbnails();
};

export const fileDecrypted = (v: Video) => {
	if (!encrypted[v] && videoFile[v] !== 'encrypted') return;
	encrypted[v] = false;
	if (videoFile[v] === 'encrypted') {
		changeVideoFile(v, 'complete');
	}
};

export const otherCopyMountsDuringDecryption = (v: Video) => {
	if (videoFile[v] !== 'encrypted' || !encrypted[v]) return;
	encrypted[v] = false;
	status[v] = 'downloaded';
	underDocumentDirectory[v] = true;
};

/** @fair */
export const versionCheckSettles = (r: Request, outcome: VersionReadOutcome) => {
	if (stage[r] !== 'versionCheck') return;
	if (outcome === 'rejects') {
		failOnOwnReadError(r);
	} else if (isSameVideoVersion(getVideoVersion(videoOf(r)), previousFailure[r])) {
		ownError[r] = true;
		settleRequest(r, 'null', outerCatchFailureVersion(r));
	} else {
		requestVideoVersion[r] = getVideoVersion(videoOf(r));
		stage[r] = 'diskCheck';
	}
};

/** @fair */
export const diskCheckSettles = (r: Request, outcome: DiskCheckOutcome) => {
	if (stage[r] !== 'diskCheck') return;
	if (outcome === 'exists' && !thumbnailOnDisk[videoOf(r)]) return;
	if (outcome === 'missing' && thumbnailOnDisk[videoOf(r)]) return;
	if (outcome === 'exists') {
		settleRequest(r, 'uri', 'null');
	} else if (outcome === 'rejects') {
		failOnOwnReadError(r);
	} else {
		stage[r] = 'queued';
		queue.push(r);
	}
};

/** @fair */
export const extractionStarts = (r: Request, outcome: VersionReadOutcome) => {
	if (queue.length === 0 || queue[0] !== r || running.length > 0) return;
	queue.shift();
	if (extractionQueueTail === 'rejected') {
		settleRequest(r, 'null', outerCatchFailureVersion(r));
	} else if (outcome === 'rejects') {
		extractionQueueTail = 'resolved';
		failOnOwnReadError(r);
	} else {
		extractionVideoVersion[r] = getVideoVersion(videoOf(r));
		getThumbnailAsync(r);
	}
};

/** @fair */
export const extractionSettles = (r: Request, outcome: ExtractionOutcome) => {
	if (!running.includes(r)) return;
	if (outcome === 'saved' && (videoFile[videoOf(r)] === 'absent' || videoFile[videoOf(r)] === 'encrypted')) return;
	running = running.filter(other => other !== r);
	if (CODE_2024 === 1) {
		stage[r] = 'idle';
		return;
	}
	if (outcome === 'saved') {
		thumbnailOnDisk[videoOf(r)] = true;
		settleRequest(r, 'uri', 'null');
	} else {
		ownError[r] = true;
		settleRequest(r, 'null', extractionVideoVersion[r]);
	}
};

/** A frame is extracted at most once per version of a video file; a new version comes only from the file changing or Clear cache. */
export const oneExtractionPerVideoVersion = () => !extractedSameVersionTwice;

/** At most one frame extraction runs at a time. */
export const oneExtractionAtATime = () => running.length <= 1;

/** A video's thumbnail fails only because its own version read, disk check, frame extraction or move failed, never because an earlier one did. */
export const failsOnlyOnOwnError = () => !failedWithoutOwnError;

/** No caller of loadVideoThumbnail gets a rejected promise; a failure resolves null. */
export const callersNeverReject = () => !callersGotRejection;

/** A frame is extracted only from a video file on disk that is decrypted, in the app's document directory and of a supported type. */
export const extractsOnlyEligibleVideos = () => !extractedIneligible;

/** A message shows a video thumbnail only when the thumbnail file is on disk, also after Clear cache deleted it. */
export const shownThumbnailIsOnDisk = () =>
	(entries.v1 !== 'ready' || !getThumbnailSource('v1') || thumbnailOnDisk.v1) &&
	(entries.v2 !== 'ready' || !getThumbnailSource('v2') || thumbnailOnDisk.v2);

/** When a message mounts with the complete video file after its thumbnail failed on an older file, that request extracts a frame from the complete file or finds its thumbnail on disk, unless its own read fails. */
export const completedVideoGetsThumbnail = () => !completeFileLeftWithoutThumbnail;

// eslint-disable-next-line no-unused-vars
const callerSettled = (v: Video) =>
	waitingCallers[firstSlot(v)] === 0 && waitingCallers[secondSlot(v)] === 0 && entries[v] !== 'pending';

/** @leadsTo callerSettled */
export const callerWaiting = (v: Video) =>
	waitingCallers[firstSlot(v)] > 0 || waitingCallers[secondSlot(v)] > 0 || entries[v] === 'pending';

/** @terminating */
export const nothingInFlight = () =>
	effectsRun === MAX_EFFECTS && stage.v1x === 'idle' && stage.v1y === 'idle' && stage.v2x === 'idle' && stage.v2y === 'idle';
