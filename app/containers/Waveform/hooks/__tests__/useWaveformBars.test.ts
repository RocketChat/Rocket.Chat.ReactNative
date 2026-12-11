import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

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

describe('mask remount key', () => {
	const originalOS = Platform.OS;
	const originalVersion = Platform.Version;

	afterEach(() => {
		Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
		Object.defineProperty(Platform, 'Version', { value: originalVersion, configurable: true });
	});

	const maskKeysBeforeAndAfterDecoding = (os: string, version: number) => {
		Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
		Object.defineProperty(Platform, 'Version', { value: version, configurable: true });
		const { result, rerender } = renderHook(({ peaks }: { peaks?: number[] }) => useWaveformBars(peaks), {
			initialProps: {}
		});
		const beforeDecoding = result.current.maskKey;
		rerender({ peaks: [0.2, 0.9, 0.5] });
		return [beforeDecoding, result.current.maskKey];
	};

	test('changes with the waveform shape on Android 7, which redraws the mask only on mount', () => {
		const [beforeDecoding, afterDecoding] = maskKeysBeforeAndAfterDecoding('android', 25);
		expect(beforeDecoding).not.toBe(afterDecoding);
	});

	test.each([
		['android', 26],
		['android', 36],
		['ios', 26]
	])('stays unset on %s %s, so the mask never remounts', (os, version) => {
		expect(maskKeysBeforeAndAfterDecoding(os, version)).toEqual([undefined, undefined]);
	});
});
