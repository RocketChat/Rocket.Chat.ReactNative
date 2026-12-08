type TVars = {
	status: string;
	fileOnDisk: boolean;
	downloading: string;
};

export const title = 'Which video a message asks a thumbnail for';

const STATUS_LABELS: Record<string, string> = {
	'to-download': 'Not downloaded',
	loading: 'Downloading',
	downloaded: 'Downloaded'
};

export const state = (vars: TVars) => [
	STATUS_LABELS[vars.status],
	`${vars.fileOnDisk ? 'file on disk' : 'no file'}${vars.downloading === 'none' ? '' : ', a download runs'}`
];

const STEP_LABELS: Record<string, string> = {
	ThumbnailEffectRuns: 'the thumbnail effect runs',
	MessageMounts: 'the message mounts and checks the media cache',
	TapStartsDownload: 'you tap to download',
	TapCancelsDownload: 'you tap to cancel the download',
	DownloadFails: 'the download fails',
	DownloadFinishes: 'the download finishes',
	MessageRecordRenders: 'the saved message record reaches the screen',
	MediaCacheCleared: 'you tap Clear cache'
};

export const step = (action: string) => STEP_LABELS[action.split('(')[0]] ?? action;
