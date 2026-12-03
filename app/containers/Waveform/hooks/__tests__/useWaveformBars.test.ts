import { act, renderHook } from '@testing-library/react-native';

import { useWaveformBars } from '../useWaveformBars';

const barsAtWidth = (peaks: number[] | undefined, width: number) => {
	const { result } = renderHook(() => useWaveformBars(peaks));
	act(() => result.current.onLayout({ nativeEvent: { layout: { width } } } as never));
	return result.current.bars;
};

test.each([
	['not decoded yet', undefined],
	['failed to decode', []]
])('draws a flat placeholder when the waveform is %s', (_state, peaks) => {
	const bars = barsAtWidth(peaks, 300);
	expect(bars).toHaveLength(40);
	expect(bars.every(peak => peak === 0)).toBe(true);
});

test('draws fewer, merged bars on a narrow track', () => {
	const peaks = Array.from({ length: 40 }, (_, index) => index / 39);
	const bars = barsAtWidth(peaks, 79);
	expect(bars).toHaveLength(20);
	expect(bars[bars.length - 1]).toBe(1);
});
