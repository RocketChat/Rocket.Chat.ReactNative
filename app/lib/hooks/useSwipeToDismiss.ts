import { usePanGesture } from 'react-native-gesture-handler';
import { type SharedValue, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const ACTIVATION_DISTANCE = 12;
const HORIZONTAL_FAIL_DISTANCE = 24;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 800;
const FULL_PROGRESS_DISTANCE = 400;
const SMALLEST_SCALE = 0.75;

export type TSwipeToDismiss = {
	progress: SharedValue<number>;
	onDismiss: () => void;
};

export const useDismissBackdropStyle = (progress: SharedValue<number>) =>
	useAnimatedStyle(() => ({
		opacity: 1 - progress.value
	}));

const alwaysStart = () => {
	'worklet';

	return true;
};

export const useSwipeToDismiss = (swipeToDismiss: TSwipeToDismiss | undefined, canStart: () => boolean = alwaysStart) => {
	const idleProgress = useSharedValue(0);
	const progress = swipeToDismiss?.progress ?? idleProgress;
	const onDismiss = swipeToDismiss?.onDismiss;
	const isEnabled = !!onDismiss;
	const translationX = useSharedValue(0);
	const translationY = useSharedValue(0);
	const isDragging = useSharedValue(false);

	const springBack = () => {
		'worklet';

		isDragging.set(false);
		translationX.set(withSpring(0));
		translationY.set(withSpring(0));
		progress.set(withSpring(0));
	};

	const gesture = usePanGesture({
		maxPointers: 1,
		activeOffsetY: [-ACTIVATION_DISTANCE, ACTIVATION_DISTANCE],
		failOffsetX: [-HORIZONTAL_FAIL_DISTANCE, HORIZONTAL_FAIL_DISTANCE],
		onActivate: () => {
			isDragging.set(isEnabled && canStart());
		},
		onUpdate: event => {
			if (!isDragging.get()) {
				return;
			}
			if (event.numberOfPointers > 1) {
				springBack();
				return;
			}
			translationX.set(event.translationX);
			translationY.set(event.translationY);
			progress.set(Math.min(Math.abs(event.translationY) / FULL_PROGRESS_DISTANCE, 1));
		},
		onDeactivate: event => {
			if (!isDragging.get()) {
				return;
			}
			const isPastThreshold = Math.abs(event.translationY) > DISMISS_DISTANCE || Math.abs(event.velocityY) > DISMISS_VELOCITY;
			if (onDismiss && !event.canceled && isPastThreshold) {
				isDragging.set(false);
				scheduleOnRN(onDismiss);
				return;
			}
			springBack();
		}
	});

	const contentStyle = useAnimatedStyle(() => ({
		transform: [
			{ translateX: translationX.value },
			{ translateY: translationY.value },
			{ scale: 1 - progress.value * (1 - SMALLEST_SCALE) }
		]
	}));

	const backdropStyle = useDismissBackdropStyle(progress);

	return { gesture, contentStyle, backdropStyle };
};
