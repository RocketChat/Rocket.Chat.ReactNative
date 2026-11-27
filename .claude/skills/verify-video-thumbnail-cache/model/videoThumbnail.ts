type Video = 'v1' | 'v2';
type DownloadStatus = 'notDownloaded' | 'loading' | 'downloaded';
type VideoType = 'video/mp4' | 'video/webm' | 'none';
type EntryState = 'none' | 'pending' | 'ready' | 'failed';
type RequestOutcome = 'open' | 'uri' | 'null' | 'rejected';
type QueueTail = 'resolved' | 'rejected';
type DiskCheckOutcome = 'exists' | 'missing' | 'rejects';
type ExtractionOutcome = 'saved' | 'thumbnailRejects' | 'moveRejects';

const CODE_2024: number = 0;
const MAX_EFFECTS = 3;

let status!: Record<Video, DownloadStatus>;
let encrypted!: Record<Video, boolean>;
let underDocumentDirectory!: Record<Video, boolean>;
let videoType!: Record<Video, VideoType>;

let effectsRun = 0;
let entries: Record<Video, EntryState> = { v1: 'none', v2: 'none' };
let requestOutcome: Record<Video, RequestOutcome> = { v1: 'open', v2: 'open' };
let waitingCallers: Record<Video, number> = { v1: 0, v2: 0 };
let diskChecks = new Set<Video>();
let queue: Video[] = [];
let running: Video[] = [];
let extractionQueueTail: QueueTail = 'resolved';

let extractions: Record<Video, number> = { v1: 0, v2: 0 };
let callersGotRejection = false;
let ownErrors = new Set<Video>();
let failedOnce = new Set<Video>();
let extractedAfterFailure = false;
let extractedIneligible = false;

const isTypeSupported = (type: VideoType) => type === 'video/mp4';

const hasThumbnailSource = (v: Video) =>
	underDocumentDirectory[v] &&
	(videoType[v] === 'none' || isTypeSupported(videoType[v])) &&
	status[v] === 'downloaded' &&
	!encrypted[v];

const isEligible = (v: Video) =>
	status[v] === 'downloaded' && !encrypted[v] && underDocumentDirectory[v] && videoType[v] !== 'video/webm';

const settleRequest = (v: Video, outcome: RequestOutcome) => {
	if (outcome === 'uri') {
		entries[v] = 'ready';
	}
	if (outcome === 'null') {
		entries[v] = 'failed';
		failedOnce.add(v);
	}
	if (outcome === 'rejected') {
		callersGotRejection = callersGotRejection || waitingCallers[v] > 0;
	}
	requestOutcome[v] = outcome;
	waitingCallers[v] = 0;
};

const getThumbnailAsync = (v: Video) => {
	extractions[v] += 1;
	if (failedOnce.has(v)) {
		extractedAfterFailure = true;
	}
	if (!isEligible(v)) {
		extractedIneligible = true;
	}
	running.push(v);
};

const loadVideoThumbnail = (v: Video) => {
	if (entries[v] === 'ready' || entries[v] === 'failed') {
		return;
	}
	if (entries[v] === 'pending') {
		if (requestOutcome[v] === 'rejected') {
			callersGotRejection = true;
		}
		if (requestOutcome[v] === 'open') {
			waitingCallers[v] += 1;
		}
		return;
	}
	entries[v] = 'pending';
	waitingCallers[v] = 1;
	diskChecks.add(v);
};

export const thumbnailEffectRuns = (v: Video) => {
	if (effectsRun >= MAX_EFFECTS) return;
	effectsRun += 1;
	if (CODE_2024 === 1) {
		getThumbnailAsync(v);
	} else if (hasThumbnailSource(v)) {
		loadVideoThumbnail(v);
	}
};

export const downloadStarts = (v: Video) => {
	if (status[v] !== 'notDownloaded') return;
	status[v] = 'loading';
};

export const downloadCancelled = (v: Video) => {
	if (status[v] !== 'loading') return;
	status[v] = 'notDownloaded';
};

export const downloadFinishes = (v: Video) => {
	if (status[v] !== 'loading') return;
	status[v] = 'downloaded';
	underDocumentDirectory[v] = true;
};

export const fileDecrypted = (v: Video) => {
	if (!encrypted[v]) return;
	encrypted[v] = false;
};

/** @fair */
export const diskCheckSettles = (v: Video, outcome: DiskCheckOutcome) => {
	if (!diskChecks.has(v)) return;
	diskChecks.delete(v);
	if (outcome === 'exists') {
		settleRequest(v, 'uri');
	} else if (outcome === 'rejects') {
		ownErrors.add(v);
		settleRequest(v, 'null');
	} else {
		queue.push(v);
	}
};

/** @fair */
export const extractionStarts = (v: Video) => {
	if (queue.length === 0 || queue[0] !== v || running.length > 0) return;
	queue.shift();
	if (extractionQueueTail === 'rejected') {
		settleRequest(v, 'null');
	} else {
		getThumbnailAsync(v);
	}
};

/** @fair */
export const extractionSettles = (v: Video, outcome: ExtractionOutcome) => {
	if (!running.includes(v)) return;
	running = running.filter(other => other !== v);
	if (CODE_2024 === 1) return;
	if (outcome === 'saved') {
		extractionQueueTail = 'resolved';
		settleRequest(v, 'uri');
	} else {
		ownErrors.add(v);
		extractionQueueTail = 'resolved';
		settleRequest(v, 'null');
	}
};

/** Each video URI gets at most one frame extraction (getThumbnailAsync) for the life of the module. */
export const oneExtractionPerVideo = () => extractions.v1 <= 1 && extractions.v2 <= 1;

/** At most one frame extraction runs at a time. */
export const oneExtractionAtATime = () => running.length <= 1;

/** A video's thumbnail fails only because its own disk check, frame extraction or move failed, never because an earlier one did. */
export const failsOnlyOnOwnError = () =>
	(entries.v1 !== 'failed' || ownErrors.has('v1')) && (entries.v2 !== 'failed' || ownErrors.has('v2'));

/** A video whose thumbnail failed is never extracted again in the session. */
export const failedNeverRetries = () => !extractedAfterFailure;

/** No caller of loadVideoThumbnail gets a rejected promise; a failure resolves null. */
export const callersNeverReject = () => !callersGotRejection;

/** A frame is extracted only from a video that is downloaded, decrypted, in the app's document directory and of a supported type. */
export const extractsOnlyEligibleVideos = () => !extractedIneligible;

// eslint-disable-next-line no-unused-vars
const callerSettled = (v: Video) => waitingCallers[v] === 0 && entries[v] !== 'pending';

/** @leadsTo callerSettled */
export const callerWaiting = (v: Video) => waitingCallers[v] > 0 || entries[v] === 'pending';

/** @terminating */
export const nothingInFlight = () =>
	effectsRun === MAX_EFFECTS && diskChecks.size === 0 && queue.length === 0 && running.length === 0;
