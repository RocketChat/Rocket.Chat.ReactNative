type TRequest = { stage: string; generation: number };
type TVars = {
	entry: { state: string };
	request: Record<string, TRequest>;
	cacheGeneration: number;
	videoKind: string;
};

const ENTRY_LABELS: Record<string, string> = {
	none: 'No thumbnail yet',
	pending: 'Thumbnail loading',
	ready: 'Thumbnail shown',
	failed: 'Thumbnail failed'
};

const STAGE_LABELS: Record<string, string> = {
	versionCheck: 'reading the video version',
	diskCheck: 'checking the disk',
	queued: 'waiting in the queue',
	versionRead: 'reading the version in the queue',
	extracting: 'extracting a frame',
	saved: 'frame saved'
};

export const title = 'Video thumbnail requests for one video';

export const state = (vars: TVars) => {
	const busy = Object.values(vars.request).filter(request => request.stage !== 'idle');
	const requests = busy.map(
		request => `${STAGE_LABELS[request.stage]}${request.generation === vars.cacheGeneration ? '' : ' (before Clear cache)'}`
	);
	return [
		vars.cacheGeneration === 0 ? 'Before Clear cache' : 'After Clear cache',
		ENTRY_LABELS[vars.entry.state],
		requests.length ? requests.join(' and ') : 'no request running'
	];
};

const STEP_LABELS: Record<string, string> = {
	ThumbnailEffectRuns: 'a message with the video mounts',
	VersionCheckSettles: 'the video version read before a retry answers',
	DiskCheckSettles: 'the disk check answers',
	TaskStarts: 'the queue starts the extraction',
	VersionReadSettles: 'the version read in the queue answers and the frame extraction starts',
	ExtractionFinishes: 'the frame extraction finishes',
	SavedSettles: 'the saved frame reaches the cache',
	MediaCacheCleared: 'you tap Clear cache',
	DownloadStarts: 'the video download starts',
	DownloadFinishes: 'the video download finishes',
	FileDecrypted: 'the video file is decrypted',
	Done: 'nothing left to do'
};

export const step = (action: string) => STEP_LABELS[action.split('(')[0]] ?? action;
