import { act, render, renderHook, screen } from '@testing-library/react-native';
import { useSharedValue } from 'react-native-reanimated';

import Waveform from '..';
import { useWaveformBars } from '../hooks/useWaveformBars';

jest.mock('~/theme', () => ({
	useTheme: () => ({ colors: { badgeBackgroundLevel1: 'muted', badgeBackgroundLevel2: 'primary' } })
}));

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

test('fills the played part to the exact progress, not to the nearest bar', () => {
	const { result } = renderHook(() => useSharedValue(0.37));
	render(<Waveform peaks={[1, 1]} progress={result.current} />);
	const styles = screen.getByTestId('waveform-played').props.style as unknown[];
	const playedStyle = styles.find(style => typeof style === 'function') as () => { width: string };
	expect(playedStyle().width).toBe('37%');
});
