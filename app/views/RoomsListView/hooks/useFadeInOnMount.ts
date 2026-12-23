import { useState } from 'react';
import { type CSSAnimationProperties, linear } from 'react-native-reanimated';

import { type ISpring, springCurve } from '../utils/springCurve';

export interface IMountFade {
	fadesOnMount: () => boolean;
	spring: ISpring;
}

export const FIRST_DRAWN_FRAME_DELAY_MS = 1;

const FADE_IN_KEYFRAMES = { from: { opacity: 0 }, to: { opacity: 1 } };
const springFadeIns = new WeakMap<ISpring, CSSAnimationProperties & { opacity: number }>();

const springFadeIn = (spring: ISpring) => {
	const cached = springFadeIns.get(spring);
	if (cached) {
		return cached;
	}
	const { durationMs, points } = springCurve(spring);
	const fadeIn = {
		opacity: 0,
		animationName: FADE_IN_KEYFRAMES,
		animationDuration: durationMs,
		animationDelay: FIRST_DRAWN_FRAME_DELAY_MS,
		animationTimingFunction: linear(...points),
		animationFillMode: 'forwards' as const
	};
	springFadeIns.set(spring, fadeIn);
	return fadeIn;
};

export const useFadeInOnMount = ({ fadesOnMount, spring }: IMountFade) => {
	const [fades] = useState(fadesOnMount);
	return fades ? springFadeIn(spring) : undefined;
};
