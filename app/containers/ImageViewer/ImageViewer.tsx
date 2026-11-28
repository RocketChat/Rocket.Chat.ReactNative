import { useRef, useState, type ReactElement } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import {
	GestureDetector,
	usePanGesture,
	usePinchGesture,
	useSimultaneousGestures,
	useTapGesture
} from 'react-native-gesture-handler';
import Animated, { withTiming, useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { Image, type ImageLoadEventData } from 'expo-image';

import Touch from '../Touch';
import { useUserPreferences } from '~/lib/methods/userPreferences';
import { AUTOPLAY_GIFS_PREFERENCES_KEY } from '~/lib/constants/keys';
import { useTheme } from '~/theme';
import I18n from '~/i18n';
import { mediaSharedTransition, type TMediaSize } from '~/lib/animations/mediaSharedTransition';
import { type TSwipeToDismiss, useSwipeToDismiss } from '~/lib/hooks/useSwipeToDismiss';

interface ImageViewerProps {
	uri: string;
	width: number;
	height: number;
	onLoadEnd?: () => void;
	altText?: string;
	isAnimated?: boolean;
	sharedTransitionTag?: string;
	initialImageSize?: TMediaSize;
	swipeToDismiss?: TSwipeToDismiss;
}

const styles = StyleSheet.create({
	container: {
		flex: 1
	},
	gestureArea: {
		width: '100%',
		height: '100%',
		alignItems: 'center',
		justifyContent: 'center'
	}
});

const AnimatedImage = Animated.createAnimatedComponent(Image);

const fullSize = { width: '100%', height: '100%' } as const;

const fitWithin = (image: TMediaSize | undefined, bounds: TMediaSize): TMediaSize | undefined => {
	if (!image?.width || !image?.height) {
		return undefined;
	}
	const scale = Math.min(bounds.width / image.width, bounds.height / image.height);
	return { width: image.width * scale, height: image.height * scale };
};

export const ImageViewer = ({
	uri = '',
	width,
	height,
	altText,
	isAnimated,
	sharedTransitionTag,
	initialImageSize,
	swipeToDismiss,
	onLoadEnd
}: ImageViewerProps): ReactElement => {
	const [autoplayGifs] = useUserPreferences<boolean>(AUTOPLAY_GIFS_PREFERENCES_KEY, true);
	const isPlayingRef = useRef(!!autoplayGifs);
	const expoImageRef = useRef<Image>(null);
	const [imageSize, setImageSize] = useState(initialImageSize);
	const onImageLoad = ({ source }: ImageLoadEventData) => setImageSize({ width: source.width, height: source.height });
	const fittedFrame = fitWithin(imageSize, { width, height });

	const handleGifPlayback = async () => {
		if (isPlayingRef.current) {
			isPlayingRef.current = false;
			await expoImageRef.current?.stopAnimating();
			return;
		}
		isPlayingRef.current = true;
		await expoImageRef.current?.startAnimating();
	};
	const [centerX, setCenterX] = useState(0);
	const [centerY, setCenterY] = useState(0);

	const onLayout = ({
		nativeEvent: {
			layout: { x, y, width, height }
		}
	}: LayoutChangeEvent) => {
		setCenterX(x + width / 2);
		setCenterY(y + height / 2);
	};

	const translationX = useSharedValue<number>(0);
	const translationY = useSharedValue<number>(0);
	const offsetX = useSharedValue<number>(0);
	const offsetY = useSharedValue<number>(0);
	const scale = useSharedValue<number>(1);
	const scaleOffset = useSharedValue<number>(1);

	const style = useAnimatedStyle(() => ({
		transform: [{ translateX: translationX.value }, { translateY: translationY.value }, { scale: scale.value }]
	}));

	const resetScaleAnimation = () => {
		'worklet';

		scaleOffset.set(1);
		offsetX.set(0);
		offsetY.set(0);
		scale.set(withSpring(1));
		translationX.set(withSpring(0, { overshootClamping: true }));
		translationY.set(withSpring(0, { overshootClamping: true }));
	};

	const clamp = (value: number, min: number, max: number) => {
		'worklet';

		return Math.max(Math.min(value, max), min);
	};

	const pinchGesture = usePinchGesture({
		onUpdate: event => {
			scale.set(clamp(scaleOffset.get() * (event.scale > 0 ? event.scale : 1), 1, 4));
		},
		onDeactivate: () => {
			scaleOffset.set(scale.get() > 0 ? scale.get() : 1);
		}
	});

	const panGesture = usePanGesture({
		maxPointers: 2,
		onActivate: () => {
			translationX.set(offsetX.get());
			translationY.set(offsetY.get());
		},
		onUpdate: event => {
			const scaleFactor = scale.get() - 1;
			translationX.set(clamp(event.translationX + offsetX.get(), -scaleFactor * centerX, scaleFactor * centerX));
			translationY.set(clamp(event.translationY + offsetY.get(), -scaleFactor * centerY, scaleFactor * centerY));
		},
		onDeactivate: () => {
			offsetX.set(translationX.get());
			offsetY.set(translationY.get());
			if (scale.get() === 1) resetScaleAnimation();
		}
	});

	const doubleTapGesture = useTapGesture({
		numberOfTaps: 2,
		maxDelay: 120,
		maxDistance: 70,
		onDeactivate: event => {
			if (scaleOffset.get() > 1) resetScaleAnimation();
			else {
				scale.set(withTiming(2, { duration: 200 }));
				translationX.set(withTiming(centerX - event.x, { duration: 200 }));
				offsetX.set(centerX - event.x);
				scaleOffset.set(2);
			}
		}
	});

	const isNotZoomed = () => {
		'worklet';

		return scaleOffset.get() === 1;
	};
	const { gesture: dismissGesture, contentStyle: dismissStyle, backdropStyle } = useSwipeToDismiss(swipeToDismiss, isNotZoomed);

	const gesture = useSimultaneousGestures(pinchGesture, panGesture, doubleTapGesture, dismissGesture);

	const { colors } = useTheme();

	const accessibilityLabel = altText?.trim() || I18n.t('A11y_image_no_description');

	const image = (
		<AnimatedImage
			accessible={!isAnimated}
			accessibilityLabel={isAnimated ? undefined : accessibilityLabel}
			accessibilityRole={isAnimated ? undefined : 'image'}
			style={fittedFrame ?? fullSize}
			contentFit={fittedFrame ? 'cover' : 'contain'}
			source={{ uri }}
			ref={expoImageRef}
			onLoad={onImageLoad}
			sharedTransitionTag={sharedTransitionTag}
			sharedTransitionStyle={mediaSharedTransition}
			onLoadEnd={onLoadEnd}
		/>
	);

	return (
		<View importantForAccessibility='no' style={[styles.container, { width, height }]}>
			<Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.surfaceNeutral }, backdropStyle]} />
			<GestureDetector gesture={gesture}>
				<Animated.View accessible={false} onLayout={onLayout} style={[styles.gestureArea, dismissStyle]}>
					<Animated.View style={[styles.gestureArea, style]}>
						{isAnimated ? (
							<Touch
								accessible
								accessibilityLabel={accessibilityLabel}
								accessibilityRole='button'
								accessibilityHint={I18n.t('A11y_image_viewer_gif_hint')}
								onPress={handleGifPlayback}
								style={styles.gestureArea}
								rectButtonStyle={styles.gestureArea}>
								{image}
							</Touch>
						) : (
							image
						)}
					</Animated.View>
				</Animated.View>
			</GestureDetector>
		</View>
	);
};
