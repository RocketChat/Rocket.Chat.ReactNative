import { type NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { Easing, SharedTransition } from 'react-native-reanimated';

export type TMediaSize = { width: number; height: number };

export type TMediaSharedTransition = {
	tag: string;
	mediaSize?: TMediaSize;
};

const MEDIA_TRANSITION_DURATION = 250;

export const mediaSharedTransition = SharedTransition.duration(MEDIA_TRANSITION_DURATION).easing(Easing.out(Easing.cubic));

export const mediaViewerScreenOptions: NativeStackNavigationOptions = {
	animation: 'fade',
	animationDuration: MEDIA_TRANSITION_DURATION,
	presentation: 'containedTransparentModal'
};
