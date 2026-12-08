type Vars = Record<string, any>;
type VideoName = 'v1' | 'v2';

const entryLabel: Record<string, string> = {
	none: 'not requested',
	pending: 'loading',
	ready: 'shown',
	failed: 'failed'
};

const stageLabel: Record<string, string> = {
	versionCheck: 'reading the video version before a retry',
	diskCheck: 'checking disk',
	queued: 'waiting in queue',
	started: 'taken from the queue, about to read the video version',
	extracting: 'frame extracting'
};

const fileLabel: Record<string, string> = {
	absent: 'no video file',
	partial: 'video file partly written',
	encrypted: 'video file complete but still encrypted',
	complete: 'video file complete'
};

const requestsOf = (video: VideoName) => (video === 'v1' ? ['v1x', 'v1y'] : ['v2x', 'v2y']);

const requesterLabel: Record<string, string> = {
	message: '',
	upload: "the upload's request ",
	composer: "the composer's request "
};

const requestLabel = (vars: Vars, request: string) =>
	`${requesterLabel[vars.requester[request]]}${vars.uploadWaitsOn === request ? '(the upload waits for it) ' : ''}${stageLabel[vars.stage[request]]}${vars.requestGeneration[request] !== vars.cacheGeneration ? ' (started before Clear cache)' : ''}`;

const thumbnailLabel = (vars: Vars, video: VideoName) => {
	const inFlight = requestsOf(video).filter(request => vars.stage[request] !== 'idle');
	const entry = vars.entries[video];
	const failedVersion = entry === 'failed' ? ` at video version ${vars.failedVideoVersion[video]}` : '';
	const requests = inFlight.map(request => requestLabel(vars, request)).join(', ');
	return `thumbnail ${entryLabel[entry]}${failedVersion}${requests ? `; ${requests}` : ''}`;
};

const videoLabel = (vars: Vars, video: VideoName) =>
	`${thumbnailLabel(vars, video)}; ${fileLabel[vars.videoFile[video]]}${vars.thumbnailOnDisk[video] ? ', thumbnail file on disk' : ''}; message ${vars.messageOnScreen[video] ? 'on' : 'off'} screen`;

export const title = 'Video thumbnail cache';

export const state = (vars: Vars) => ({
	'Video 1': videoLabel(vars, 'v1'),
	'Video 2': videoLabel(vars, 'v2')
});

const stepLabels: Record<string, string | null> = {
	thumbnailEffectRuns: 'a message with the video mounts, or its local video path changes',
	uploadRequestsThumbnail:
		'you send video 1 and its upload asks for the frame before its row appears, joining a request already in flight',
	composerRequestsThumbnail: 'you pick video 1 and the composer thumbnail asks for its frame',
	downloadStarts: 'the video starts downloading',
	downloadCancelled: 'the download is cancelled',
	downloadFinishes: 'the video finishes downloading',
	messageRemountsOnCachedFile: 'the message mounts again and finds the video file on disk',
	mediaCacheCleared: 'you clear the cache in Settings',
	fileDecrypted: 'the video is decrypted',
	otherCopyMountsDuringDecryption:
		'another copy of the message, already decrypted, mounts on the same file while it is still encrypted',
	messageScrollsOnOrOffScreen: 'the message with the video scrolls on or off screen',
	versionCheckSettles: 'the video version read before a retry answers',
	diskCheckSettles: 'the disk check answers',
	extractionStarts:
		'the extraction taken from the queue starts: a request from before Clear cache is skipped, any other reads the video version and the decoder opens the file',
	extractionSettles: 'the frame extraction finishes'
};

export const step = (action: string) => stepLabels[action.split('(')[0]] ?? null;
