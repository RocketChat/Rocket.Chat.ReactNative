import { isIOS } from './deviceInfo';

const PLAYABLE_VIDEO_TYPES = [
	'video/quicktime',
	'video/mp4',
	'video/x-m4v',
	'video/3gpp',
	...(isIOS ? [] : ['video/3gp', 'video/mkv', 'video/x-matroska', 'video/webm'])
];

export const isPlayableVideoType = (type: string | undefined): boolean => !type || PLAYABLE_VIDEO_TYPES.includes(type);
