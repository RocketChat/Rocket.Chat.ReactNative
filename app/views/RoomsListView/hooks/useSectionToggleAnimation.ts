import { useCallback, useEffect, useMemo } from 'react';
import {
	type EntryExitAnimationFunction,
	type ExitAnimationsValues,
	type ILayoutAnimationBuilder,
	type LayoutAnimationsValues,
	ReduceMotion,
	type SharedValue,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withSpring,
	withTiming,
	type WithSpringConfig
} from 'react-native-reanimated';
import { runOnUISync } from 'react-native-worklets';

import { FIRST_DRAWN_FRAME_DELAY_MS, type IMountFade } from './useFadeInOnMount';
import { useSectionReveal } from './useSectionReveal';

const SPRING_STIFFNESS = 520;
const SPRING_DAMPING = 45.6;
const SPRING_MASS = 1;
const SECTION_SPRING = {
	stiffness: SPRING_STIFFNESS,
	damping: SPRING_DAMPING,
	mass: SPRING_MASS,
	reduceMotion: ReduceMotion.System
};
const BADGE_IN_SPRING = { stiffness: 313, damping: 32.6, mass: 1, reduceMotion: ReduceMotion.System };
const BADGE_OUT_SPRING = { stiffness: 376, damping: 38, mass: 1, reduceMotion: ReduceMotion.System };
export const TOGGLE_SETTLE_MS = 500;
const UNUSED_TOGGLE_DISARM_MS = 2000;
const COVER_HANDOFF_MS = 50;

const slideTo = (offset: number) => {
	'worklet';
	return withDelay(FIRST_DRAWN_FRAME_DELAY_MS, withSpring(offset, SECTION_SPRING));
};

const jumpTo = (offset: number) => {
	'worklet';
	return withTiming(offset, { duration: 0 });
};

const isOnScreen = (globalOriginY: number, height: number, windowHeight: number) => {
	'worklet';
	return globalOriginY + height > 0 && globalOriginY < windowHeight;
};

const reflow = (values: LayoutAnimationsValues) => {
	'worklet';
	const { windowHeight } = values;
	const isVisible =
		isOnScreen(values.currentGlobalOriginY, values.currentHeight, windowHeight) ||
		isOnScreen(values.targetGlobalOriginY, values.targetHeight, windowHeight);
	const moveTo = isVisible ? slideTo : jumpTo;
	return {
		initialValues: {
			originX: values.currentOriginX,
			originY: values.currentOriginY,
			width: values.currentWidth,
			height: values.currentHeight
		},
		animations: {
			originX: moveTo(values.targetOriginX),
			originY: moveTo(values.targetOriginY),
			width: moveTo(values.targetWidth),
			height: moveTo(values.targetHeight)
		}
	};
};

const isInsideToggle = (isToggling: SharedValue<boolean>, toggleAnimatedAt: SharedValue<number>) => {
	'worklet';
	const animatedAt = toggleAnimatedAt.get();
	return isToggling.get() && (!animatedAt || Date.now() - animatedAt < TOGGLE_SETTLE_MS);
};

const isOffScreen = (values: ExitAnimationsValues) => {
	'worklet';
	return values.currentGlobalOriginY >= values.windowHeight || values.currentGlobalOriginY + values.currentHeight <= 0;
};

const isAnimatingToggle = (isToggling: SharedValue<boolean>, toggleAnimatedAt: SharedValue<number>) => {
	'worklet';
	if (isToggling.get() && !toggleAnimatedAt.get()) {
		toggleAnimatedAt.set(Date.now());
	}
	return isInsideToggle(isToggling, toggleAnimatedAt);
};

export const SECTION_REFLOW: ILayoutAnimationBuilder = { build: () => reflow };

const coverExiting: EntryExitAnimationFunction = () => {
	'worklet';
	return {
		initialValues: {},
		animations: { opacity: withDelay(COVER_HANDOFF_MS, withTiming(0, { duration: 0 })) }
	};
};

const createToggleFades = (isToggling: SharedValue<boolean>, toggleAnimatedAt: SharedValue<number>, isReducedMotion: boolean) => {
	const fadeOut =
		(spring: WithSpringConfig): EntryExitAnimationFunction =>
		(values: ExitAnimationsValues) => {
			'worklet';
			if (isReducedMotion || !isAnimatingToggle(isToggling, toggleAnimatedAt) || isOffScreen(values)) {
				return { initialValues: {}, animations: {} };
			}
			return {
				initialValues: { opacity: 1 },
				animations: { opacity: withDelay(FIRST_DRAWN_FRAME_DELAY_MS, withSpring(0, spring)) }
			};
		};
	const fadesOnMount = () => !isReducedMotion && isInsideToggle(isToggling, toggleAnimatedAt);

	return {
		rowFadeIn: { fadesOnMount, spring: SECTION_SPRING } satisfies IMountFade,
		rowExiting: fadeOut(SECTION_SPRING),
		badgeFadeIn: { fadesOnMount, spring: BADGE_IN_SPRING } satisfies IMountFade,
		badgeExiting: fadeOut(BADGE_OUT_SPRING)
	};
};

export const useSectionToggleAnimation = (
	collapsedGroups: ReadonlySet<string>,
	toggleGroup: (group: string) => void,
	rowCount: number
) => {
	const isReducedMotion = useReducedMotion();
	const isToggling = useSharedValue(false);
	const toggleAnimatedAt = useSharedValue(0);
	const coverOffset = useSharedValue(0);
	const coverShownAt = useSharedValue(0);
	const { cover, setHeaderBottom } = useSectionReveal(collapsedGroups, rowCount);

	useEffect(() => {
		const disarm = setTimeout(() => isToggling.set(false), UNUSED_TOGGLE_DISARM_MS);
		return () => clearTimeout(disarm);
	}, [collapsedGroups, isToggling]);

	const onToggle = useCallback(
		(group: string, headerBottom: number) => {
			runOnUISync(() => {
				'worklet';
				toggleAnimatedAt.set(0);
				isToggling.set(true);
			});
			setHeaderBottom(headerBottom);
			toggleGroup(group);
		},
		[isToggling, toggleAnimatedAt, setHeaderBottom, toggleGroup]
	);

	const { rowFadeIn, rowExiting, badgeFadeIn, badgeExiting } = useMemo(
		() => createToggleFades(isToggling, toggleAnimatedAt, isReducedMotion),
		[isToggling, toggleAnimatedAt, isReducedMotion]
	);

	const coverEntering: EntryExitAnimationFunction = () => {
		'worklet';
		if (!isToggling.get()) {
			return { initialValues: {}, animations: {} };
		}
		const { distance, travel } = cover;
		const now = Date.now();
		const visibleCoverOffset = now - coverShownAt.get() < TOGGLE_SETTLE_MS ? coverOffset.get() : 0;
		coverShownAt.set(now);
		const onScreenOffset = visibleCoverOffset - distance;
		const startOffset = distance > 0 ? onScreenOffset : Math.min(onScreenOffset, travel);
		const settledOffset = distance > 0 ? travel - distance : 0;
		coverOffset.set(startOffset);
		coverOffset.set(slideTo(settledOffset));
		return {
			initialValues: { opacity: 1, transform: [{ translateY: startOffset }] },
			animations: {
				opacity: withDelay(TOGGLE_SETTLE_MS, withTiming(0, { duration: 0 })),
				transform: [{ translateY: slideTo(settledOffset) }]
			}
		};
	};

	return {
		onToggle,
		rowFadeIn,
		rowExiting,
		badgeFadeIn,
		badgeExiting,
		revealKey: cover.revealKey,
		coverEntering: cover.revealKey && !isReducedMotion ? coverEntering : undefined,
		coverExiting
	};
};
