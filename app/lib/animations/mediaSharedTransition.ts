import { Easing, SharedTransition } from 'react-native-reanimated';

export type TMediaSize = { width: number; height: number };

export type TMediaSharedTransition = {
	tag: string;
	mediaSize?: TMediaSize;
};

export const MEDIA_TRANSITION_DURATION = 250;

export const mediaSharedTransition = SharedTransition.duration(MEDIA_TRANSITION_DURATION).easing(Easing.out(Easing.cubic));
