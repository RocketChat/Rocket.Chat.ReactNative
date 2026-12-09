type Video = 'v1' | 'v2';
type Request = 'v1x' | 'v1y' | 'v2x' | 'v2y';
type DownloadStatus = 'notDownloaded' | 'loading' | 'downloaded';
type VideoType = 'video/mp4' | 'video/webm';
type EntryState = 'none' | 'pending' | 'ready' | 'failed';
type VideoVersion = 'null' | 'partial' | 'encrypted' | 'complete';
type PreviousFailure = VideoVersion | 'noFailure';
type RequestOutcome = 'ready' | 'failed' | 'skipped' | 'rejected';
type RequestStage = 'idle' | 'versionCheck' | 'diskCheck' | 'queued' | 'started' | 'extracting';
type DiskCheckOutcome = 'exists' | 'missing' | 'rejects';
type VersionReadOutcome = 'reads' | 'rejects';
type ExtractionOutcome = 'saved' | 'thumbnailRejects' | 'moveRejects';
type VideoFile = 'absent' | 'partial' | 'encrypted' | 'complete';
type Requester = 'message' | 'upload' | 'composer';
type UploadWait = Request | 'none';
type CopyStage = 'idle' | 'copying' | 'done';
type CopyOutcome = 'copied' | 'rejects';

const CODE_2024: number = 0;
const MAX_EFFECTS = 3;
const SLICES = 64;
const SLICE: number = -1;

let status!: Record<Video, DownloadStatus>;
let encrypted!: Record<Video, boolean>;
let localTitleLink!: Record<Video, boolean>;
let videoType!: Record<Video, VideoType>;
let videoFile!: Record<Video, VideoFile>;
let downloading!: Record<Video, boolean>;
let thumbnailOnDisk!: Record<Video, boolean>;
let cacheCleared = false;
let uploadRequested = false;
let composerRequested = false;
let copyStage: CopyStage = 'idle';
let copyGeneration = 0;

let effectsRun = 0;
let cacheGeneration = 0;
let entries: Record<Video, EntryState> = { v1: 'none', v2: 'none' };
let failedVideoVersion: Record<Video, VideoVersion> = { v1: 'null', v2: 'null' };
let subscribersSeeReady: Record<Video, boolean> = { v1: false, v2: false };
let entryFrame: Record<Video, Video> = { v1: 'v1', v2: 'v2' };
let frameDeletedUnderReadyEntry: Record<Video, boolean> = { v1: false, v2: false };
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
let waitingExtractions: Request[] = [];
let isExtracting = false;
let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
let requester: Record<Request, Requester> = { v1x: 'message', v1y: 'message', v2x: 'message', v2y: 'message' };
let joinedShownFirst: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
let joinedByComposer: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
let uploadWaitsOn: UploadWait = 'none';
let uploadGeneration = 0;
let running: Request[] = [];

let eligibleWhenRequested: Record<Request, boolean> = { v1x: true, v1y: true, v2x: true, v2y: true };
let ownError: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
let frameTriedOnCurrentFile: Record<Video, boolean> = { v1: false, v2: false };
let currentRequestExtractedCurrentFile: Record<Video, boolean> = { v1: false, v2: false };
let owedCompleteFileThumbnail: Record<Video, boolean> = { v1: false, v2: false };
let extractedSameVersionTwice = false;
let loadRejected = false;
let failedWithoutOwnError = false;
let completeFileLeftWithoutThumbnail = false;
let extractedIneligible = false;
let extractedForOldGeneration = false;
let startedOffScreenOverOnScreen = false;
let uploadWentOnWhileFramePending = false;
let loadKeptDeletedFrame = false;
let readySetOnDeletedFrame = false;
let copyStartedOnDeletedFrame = false;
let cachedCopyLost = false;

const videoOf = (r: Request): Video => (r === 'v1x' || r === 'v1y' ? 'v1' : 'v2');
const firstSlot = (v: Video): Request => (v === 'v1' ? 'v1x' : 'v2x');
const secondSlot = (v: Video): Request => (v === 'v1' ? 'v1y' : 'v2y');
const freeSlot = (v: Video): Request => (stage[firstSlot(v)] === 'idle' ? firstSlot(v) : secondSlot(v));

const isCurrentRequest = (r: Request) => requestGeneration[r] === cacheGeneration;

const getVideoVersion = (v: Video): VideoVersion => (videoFile[v] === 'absent' ? 'null' : videoFile[v]);

const isSameVideoVersion = (first: VideoVersion, second: PreviousFailure) => first === second;

const isPlayableVideoType = (v: Video) => videoType[v] === 'video/mp4';

const isPlayable = (v: Video) => isPlayableVideoType(v);

const getThumbnailSource = (v: Video) => localTitleLink[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);

const isEligible = (v: Video) => videoFile[v] !== 'absent' && !encrypted[v] && localTitleLink[v] && videoType[v] !== 'video/webm';

const statusIndex = (s: DownloadStatus) => (s === 'notDownloaded' ? 0 : s === 'loading' ? 1 : 2);

const fileIndex = (f: VideoFile) => (f === 'absent' ? 0 : f === 'partial' ? 1 : f === 'encrypted' ? 2 : 3);

const startIndex = () =>
	(videoType.v1 === 'video/mp4' ? 0 : 1) +
	(videoType.v2 === 'video/mp4' ? 0 : 2) +
	(encrypted.v1 ? 0 : 4) +
	(encrypted.v2 ? 0 : 8) +
	(thumbnailOnDisk.v1 ? 0 : 16) +
	(thumbnailOnDisk.v2 ? 0 : 32) +
	(localTitleLink.v1 ? 0 : 64) +
	(localTitleLink.v2 ? 0 : 128) +
	256 * (statusIndex(status.v1) + 3 * statusIndex(status.v2) + 9 * fileIndex(videoFile.v1) + 36 * fileIndex(videoFile.v2));

const inSlice = () => SLICE === -1 || startIndex() % SLICES === SLICE;

/** @initially */
export const consistentStart = () =>
	inSlice() &&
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

const isFrameOnDisk = (v: Video) => thumbnailOnDisk[entryFrame[v]];

const setEntry = (v: Video, entry: EntryState) => {
	entries[v] = entry;
	subscribersSeeReady[v] = entry === 'ready';
	frameDeletedUnderReadyEntry[v] = false;
	readySetOnDeletedFrame = readySetOnDeletedFrame || (entry === 'ready' && !isFrameOnDisk(v));
};

const setReadyEntry = (v: Video, frame: Video) => {
	entryFrame[v] = frame;
	setEntry(v, 'ready');
};

const uploadGoesOn = () => {
	uploadWaitsOn = 'none';
	uploadWentOnWhileFramePending =
		uploadWentOnWhileFramePending || (entries.v1 === 'pending' && uploadGeneration === cacheGeneration);
};

const settleRequest = (r: Request, outcome: RequestOutcome, version: VideoVersion) => {
	const v = videoOf(r);
	if (outcome === 'rejected') {
		loadRejected = true;
	} else if (outcome !== 'skipped' && isCurrentRequest(r)) {
		if (outcome === 'ready') {
			setReadyEntry(v, v);
			failedVideoVersion[v] = 'null';
			owedCompleteFileThumbnail[v] = false;
		} else {
			setEntry(v, 'failed');
			failedVideoVersion[v] = version;
			failedWithoutOwnError = failedWithoutOwnError || !ownError[r];
			completeFileLeftWithoutThumbnail = completeFileLeftWithoutThumbnail || owedCompleteFileThumbnail[v];
		}
	}
	stage[r] = 'idle';
	requestGeneration[r] = 0;
	previousFailure[r] = 'noFailure';
	requestVideoVersion[r] = 'null';
	extractionVideoVersion[r] = 'null';
	eligibleWhenRequested[r] = true;
	ownError[r] = false;
	requester[r] = 'message';
	joinedShownFirst[r] = false;
	joinedByComposer[r] = false;
	if (uploadWaitsOn === r) {
		uploadGoesOn();
	}
};

const outerCatchFailureVersion = (r: Request): VideoVersion => (previousFailure[r] === 'noFailure' ? 'null' : previousFailure[r]);

const failOnOwnReadError = (r: Request) => {
	ownError[r] = true;
	owedCompleteFileThumbnail[videoOf(r)] = false;
	settleRequest(r, 'failed', outerCatchFailureVersion(r));
};

const getThumbnailAsync = (r: Request) => {
	const v = videoOf(r);
	if (CODE_2024 === 0 && requestGeneration[r] !== cacheGeneration) {
		extractedForOldGeneration = true;
	}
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

const isShownFirst = () => true;

const isOnScreen = (r: Request) => (requester[r] === 'message' ? messageOnScreen[videoOf(r)] : isShownFirst());

const isAnyRequesterOnScreen = (r: Request) => isOnScreen(r) || joinedShownFirst[r];

const goesFirst = (r: Request) =>
	requester[r] !== 'message' || joinedByComposer[r] || uploadWaitsOn === r || messageOnScreen[videoOf(r)];

const findNextExtractionIndex = () => {
	const newestOnScreen = waitingExtractions.toReversed().findIndex(r => isAnyRequesterOnScreen(r));
	return newestOnScreen === -1 ? waitingExtractions.length - 1 : waitingExtractions.length - 1 - newestOnScreen;
};

const startNextExtraction = () => {
	const hasNext = waitingExtractions.length > 0;
	isExtracting = hasNext;
	if (hasNext) {
		const index = findNextExtractionIndex();
		const next = waitingExtractions[index];
		startedOffScreenOverOnScreen =
			startedOffScreenOverOnScreen || (!goesFirst(next) && waitingExtractions.some(waiting => goesFirst(waiting)));
		stage[next] = 'started';
		waitingExtractions = waitingExtractions.slice(0, index).concat(waitingExtractions.slice(index + 1));
	}
};

const runOnScreenFirst = (r: Request) => {
	stage[r] = 'queued';
	waitingExtractions.push(r);
	if (!isExtracting) {
		startNextExtraction();
	}
};

const pendingRequest = (v: Video): UploadWait => {
	const inFlight = (r: Request) => stage[r] !== 'idle' && isCurrentRequest(r);
	if (inFlight(firstSlot(v))) return firstSlot(v);
	return inFlight(secondSlot(v)) ? secondSlot(v) : 'none';
};

const awaitedBy = (from: Requester, r: UploadWait) => {
	if (from === 'upload') {
		uploadWaitsOn = r;
	}
};

const joinPendingRequest = (v: Video, from: Requester) => {
	const r = pendingRequest(v);
	if (r === 'none') return;
	if (from !== 'message') {
		joinedShownFirst[r] = true;
	}
	if (from === 'composer') {
		joinedByComposer[r] = true;
	}
};

const loadVideoThumbnail = (v: Video, from: Requester) => {
	if (entries[v] === 'ready' && isFrameOnDisk(v)) {
		return;
	}
	if (entries[v] === 'pending') {
		joinPendingRequest(v, from);
		awaitedBy(from, pendingRequest(v));
		return;
	}
	const r = freeSlot(v);
	if (stage[r] !== 'idle') return;
	requester[r] = from;
	requestGeneration[r] = cacheGeneration;
	previousFailure[r] = entries[v] === 'failed' ? failedVideoVersion[v] : 'noFailure';
	stage[r] = entries[v] === 'failed' ? 'versionCheck' : 'diskCheck';
	eligibleWhenRequested[r] = isEligible(v);
	ownError[r] = false;
	failedVideoVersion[v] = 'null';
	if (entries[v] === 'ready') {
		setEntry(v, 'pending');
	} else {
		entries[v] = 'pending';
	}
	awaitedBy(from, r);
};

const keepsNoDeletedFrameAfterLoad = (v: Video) => {
	loadKeptDeletedFrame = loadKeptDeletedFrame || (entries[v] === 'ready' && !isFrameOnDisk(v));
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
		loadVideoThumbnail(v, 'message');
		keepsNoDeletedFrameAfterLoad(v);
		completeFileLeftWithoutThumbnail =
			completeFileLeftWithoutThumbnail || (owedCompleteFileThumbnail[v] && entries[v] !== 'pending');
	}
};

const isPickedFile = () => status.v1 === 'downloaded' && localTitleLink.v1 && !encrypted.v1 && videoFile.v1 === 'complete';

export const uploadRequestsThumbnail = () => {
	if (CODE_2024 === 1 || uploadRequested || effectsRun >= MAX_EFFECTS) return;
	if (!isPickedFile()) return;
	if (!isPlayableVideoType('v1')) return;
	uploadRequested = true;
	effectsRun += 1;
	uploadGeneration = cacheGeneration;
	loadVideoThumbnail('v1', 'upload');
	keepsNoDeletedFrameAfterLoad('v1');
	if (uploadWaitsOn === 'none') {
		uploadGoesOn();
	}
};

export const composerRequestsThumbnail = () => {
	if (CODE_2024 === 1 || composerRequested || effectsRun >= MAX_EFFECTS) return;
	if (!isPickedFile()) return;
	if (!isPlayableVideoType('v1')) return;
	composerRequested = true;
	effectsRun += 1;
	loadVideoThumbnail('v1', 'composer');
	keepsNoDeletedFrameAfterLoad('v1');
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
	localTitleLink[v] = true;
};

export const messageRemountsOnCachedFile = (v: Video) => {
	if (videoFile[v] === 'absent' || encrypted[v]) return;
	if (status[v] === 'downloaded' && localTitleLink[v]) return;
	status[v] = 'downloaded';
	localTitleLink[v] = true;
};

const resetVideoThumbnails = () => {
	cacheGeneration += 1;
	entries = { v1: 'none', v2: 'none' };
	failedVideoVersion = { v1: 'null', v2: 'null' };
	subscribersSeeReady = { v1: false, v2: false };
	entryFrame = { v1: 'v1', v2: 'v2' };
	frameDeletedUnderReadyEntry = { v1: false, v2: false };
};

export const mediaCacheCleared = () => {
	if (cacheCleared) return;
	cacheCleared = true;
	changeVideoFile('v1', 'absent');
	changeVideoFile('v2', 'absent');
	thumbnailOnDisk = { v1: false, v2: false };
	downloading = { v1: false, v2: false };
	status = { v1: 'notDownloaded', v2: 'notDownloaded' };
	localTitleLink = { v1: false, v2: false };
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
	localTitleLink[v] = true;
};

export const messageScrollsOnOrOffScreen = (v: Video) => {
	if (waitingExtractions.length === 0) return;
	messageOnScreen[v] = !messageOnScreen[v];
};

export const systemDeletesPickedFrame = () => {
	if (!thumbnailOnDisk.v1) return;
	thumbnailOnDisk.v1 = false;
	currentRequestExtractedCurrentFile.v1 = false;
	frameDeletedUnderReadyEntry = {
		v1: frameDeletedUnderReadyEntry.v1 || entries.v1 === 'ready',
		v2: frameDeletedUnderReadyEntry.v2 || (entries.v2 === 'ready' && entryFrame.v2 === 'v1')
	};
};

const isSentFilePlaced = () => videoFile.v2 === 'complete' && !encrypted.v2 && !downloading.v2;

export const copyVideoThumbnail = () => {
	if (CODE_2024 === 1 || copyStage !== 'idle' || !uploadRequested || uploadWaitsOn !== 'none' || !isSentFilePlaced()) return;
	if (entries.v1 !== 'ready' || !isFrameOnDisk('v1') || entries.v2 !== 'none') {
		copyStage = 'done';
		return;
	}
	copyStartedOnDeletedFrame = copyStartedOnDeletedFrame || !isFrameOnDisk('v1');
	copyGeneration = cacheGeneration;
	copyStage = 'copying';
};

const COPY_ERROR_CAUGHT = true;

/** @fair */
export const copySettles = (outcome: CopyOutcome) => {
	if (copyStage !== 'copying') return;
	if (outcome === 'copied' && !thumbnailOnDisk.v1) return;
	copyStage = 'done';
	if (outcome === 'rejects') {
		cachedCopyLost = !COPY_ERROR_CAUGHT;
		return;
	}
	thumbnailOnDisk.v2 = true;
	if (copyGeneration === cacheGeneration && entries.v2 === 'none') {
		setReadyEntry('v2', 'v1');
	}
};

/** @fair */
export const versionCheckSettles = (r: Request, outcome: VersionReadOutcome) => {
	if (stage[r] !== 'versionCheck') return;
	if (outcome === 'rejects') {
		failOnOwnReadError(r);
	} else if (isSameVideoVersion(getVideoVersion(videoOf(r)), previousFailure[r])) {
		ownError[r] = true;
		settleRequest(r, 'failed', outerCatchFailureVersion(r));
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
		settleRequest(r, 'ready', 'null');
	} else if (outcome === 'rejects') {
		failOnOwnReadError(r);
	} else {
		runOnScreenFirst(r);
	}
};

/** @fair */
export const extractionStarts = (r: Request, outcome: VersionReadOutcome) => {
	if (stage[r] !== 'started') return;
	if (!isCurrentRequest(r)) {
		settleRequest(r, 'skipped', 'null');
		startNextExtraction();
	} else if (outcome === 'rejects') {
		failOnOwnReadError(r);
		startNextExtraction();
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
		settleRequest(r, 'ready', 'null');
	} else {
		ownError[r] = true;
		settleRequest(r, 'failed', extractionVideoVersion[r]);
	}
	startNextExtraction();
};

/** A frame is extracted at most once per version of a video file; a new version comes only from the file changing or Clear cache. */
export const oneExtractionPerVideoVersion = () => !extractedSameVersionTwice;

/** A request from an older cache generation (started before Clear cache) never starts a frame extraction. */
export const oldGenerationNeverExtracts = () => !extractedForOldGeneration;

/** At most one frame extraction runs at a time. */
export const oneExtractionAtATime = () => running.length <= 1;

const anyRequestIn = (s: RequestStage) => stage.v1x === s || stage.v1y === s || stage.v2x === s || stage.v2y === s;

/** While a request waits in the extraction queue, another extraction is starting or running, so the queue never stalls. */
export const queueNeverStalls = () => !anyRequestIn('queued') || anyRequestIn('started') || anyRequestIn('extracting');

/** A video's thumbnail fails only because its own version read, disk check, frame extraction or move failed, never because an earlier one did. */
export const failsOnlyOnOwnError = () => !failedWithoutOwnError;

/** The promise loadVideoThumbnail returns never rejects; a failure settles the entry as failed. */
export const loadNeverRejects = () => !loadRejected;

/** Subscribers are notified whenever a request settles the entry, so what they read through getCachedVideoThumbnail is the entry's current state. */
export const subscribersNotifiedOnSettle = () =>
	subscribersSeeReady.v1 === (entries.v1 === 'ready') && subscribersSeeReady.v2 === (entries.v2 === 'ready');

/** A frame is extracted only from a video file on disk that is decrypted, local (title_link is a file:// URI) and of a supported type. */
export const extractsOnlyEligibleVideos = () => !extractedIneligible;

/** A message shows a video thumbnail only when the frame file is on disk, also after Clear cache deleted it, unless the system deleted that file after the entry became ready and no load has run since. */
export const shownThumbnailIsOnDisk = () =>
	(entries.v1 !== 'ready' || !getThumbnailSource('v1') || isFrameOnDisk('v1') || frameDeletedUnderReadyEntry.v1) &&
	(entries.v2 !== 'ready' || !getThumbnailSource('v2') || isFrameOnDisk('v2') || frameDeletedUnderReadyEntry.v2);

/** After loadVideoThumbnail returns (a message mount, the upload or the composer), the entry is never ready on a frame file the system deleted: the load resolves the frame again. */
export const loadRetriesDeletedFrame = () => !loadKeptDeletedFrame;

/** A request or the copy sets an entry ready only while the frame file it names is on disk. */
export const readyOnlyOnFrameOnDisk = () => !readySetOnDeletedFrame;

/** copyVideoThumbnail never starts copying a picked video's frame file that is already gone. */
export const copySkipsDeletedFrame = () => !copyStartedOnDeletedFrame;

/** A frame copy that fails never drops the sent video's cached copy. */
export const placeKeepsCachedCopy = () => !cachedCopyLost;

/** When a message mounts with the complete video file after its thumbnail failed on an older file, that request extracts a frame from the complete file or finds its thumbnail on disk, unless its own read fails. */
export const completedVideoGetsThumbnail = () => !completeFileLeftWithoutThumbnail;

/** When an extraction is taken from the queue while some waiting request is the composer's, the upload's, one the upload waits for, or its message is on screen, the one taken is one of those. */
export const extractsOnScreenFirst = () => !startedOffScreenOverOnScreen;

/** When the upload goes on to create its record, the picked video's frame is no longer pending, unless Clear cache ran since the upload asked for it. */
export const uploadWaitsForPendingFrame = () => !uploadWentOnWhileFramePending;

// eslint-disable-next-line no-unused-vars
const uploadDone = () => uploadWaitsOn === 'none';

/** @leadsTo uploadDone */
export const uploadNeverHangs = () => uploadWaitsOn !== 'none';

// eslint-disable-next-line no-unused-vars
const entrySettled = (v: Video) => entries[v] !== 'pending';

/** @leadsTo entrySettled */
export const pendingEntrySettles = (v: Video) => entries[v] === 'pending';

/** @terminating */
export const nothingInFlight = () =>
	effectsRun === MAX_EFFECTS &&
	copyStage !== 'copying' &&
	stage.v1x === 'idle' &&
	stage.v1y === 'idle' &&
	stage.v2x === 'idle' &&
	stage.v2y === 'idle';
