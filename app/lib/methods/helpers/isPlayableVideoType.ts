import { isIOS } from './deviceInfo';

const PLAYABLE_VIDEO_TYPES = ['video/quicktime', 'video/mp4', ...(isIOS ? [] : ['video/3gp', 'video/mkv'])];

export const isPlayableVideoType = (type: string | undefined): boolean => !type || PLAYABLE_VIDEO_TYPES.includes(type);
