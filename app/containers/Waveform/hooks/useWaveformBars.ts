import { useState } from 'react';
import { type LayoutChangeEvent, Platform } from 'react-native';

import { WAVEFORM_BAR_COUNT } from '~/lib/methods/audioWaveform/computeWaveformPeaks';
import { countBars, fitPeaks } from '../layoutBars';

const FLAT_PEAKS: number[] = new Array(WAVEFORM_BAR_COUNT).fill(0);

const ANDROID_REDRAWS_MASK_ON_CHILD_CHANGE = 26;

const maskRedrawsOnlyOnMount = () => Platform.OS === 'android' && Platform.Version < ANDROID_REDRAWS_MASK_ON_CHILD_CHANGE;

export const useWaveformBars = (peaks: number[] | undefined) => {
	const [width, setWidth] = useState<number>();
	const source = peaks?.length ? peaks : FLAT_PEAKS;
	const count = width ? countBars(width, source.length) : source.length;
	const bars = fitPeaks(source, count);
	const maskKey = maskRedrawsOnlyOnMount() ? bars.join() : undefined;
	const onLayout = (event: LayoutChangeEvent) => setWidth(Math.floor(event.nativeEvent.layout.width));
	return { bars, maskKey, onLayout };
};
