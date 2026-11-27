type Vars = Record<string, any>;

const entryLabel: Record<string, string> = {
	none: 'not requested',
	pending: 'loading',
	ready: 'shown',
	failed: 'failed'
};

const holds = (collection: unknown, video: string) => Object.values(collection ?? {}).includes(video);

const fileLabel: Record<string, string> = {
	absent: 'no video file',
	partial: 'video file partly written',
	complete: 'video file complete'
};

const thumbnailLabel = (vars: Vars, video: 'v1' | 'v2') => {
	if (holds(vars.running, video)) return 'frame extracting';
	if (holds(vars.queue, video)) return 'waiting in queue';
	if (holds(vars.diskChecks, video)) return 'checking disk';
	return `thumbnail ${entryLabel[vars.entries[video]]}`;
};

const videoLabel = (vars: Vars, video: 'v1' | 'v2') =>
	`${thumbnailLabel(vars, video)}; ${fileLabel[vars.videoFile[video]]}${vars.thumbnailOnDisk[video] ? ', thumbnail file on disk' : ''}`;

export const title = 'Video thumbnail cache';

export const state = (vars: Vars) => ({
	'Video 1': videoLabel(vars, 'v1'),
	'Video 2': videoLabel(vars, 'v2')
});

const stepLabels: Record<string, string | null> = {
	thumbnailEffectRuns: 'a message with the video mounts or re-renders',
	downloadStarts: 'the video starts downloading',
	downloadCancelled: 'the download is cancelled',
	downloadFinishes: 'the video finishes downloading',
	messageRemountsOnCachedFile: 'the message mounts again and finds the video file on disk',
	mediaCacheCleared: 'you clear the cache in Settings',
	fileDecrypted: 'the video is decrypted',
	diskCheckSettles: 'the disk check answers',
	extractionStarts: 'the queue starts the frame extraction',
	extractionSettles: 'the frame extraction finishes'
};

export const step = (action: string) => stepLabels[action.split('(')[0]] ?? null;
