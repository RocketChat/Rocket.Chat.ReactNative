import { useState } from 'react';
import { type LayoutChangeEvent, PixelRatio, View, type ViewStyle } from 'react-native';

import { useTheme } from '~/theme';
import { WAVEFORM_BAR_COUNT } from '~/lib/methods/audioWaveform/computeWaveformPeaks';
import { BAR_WIDTH, countBars } from './layoutBars';
import { MIN_BAR_HEIGHT } from './WaveformBar';
import styles from './styles';

const TRACK_HEIGHT = styles.track.height;
const FLAT_BAR_HEIGHT = TRACK_HEIGHT * MIN_BAR_HEIGHT;
const DEVICE_PIXEL = 1 / PixelRatio.get();

const CAP_RADIUS = BAR_WIDTH / 2 + DEVICE_PIXEL / 2;
const CAP_SOLID_UNTIL = ((BAR_WIDTH / 2 - DEVICE_PIXEL / 2) / CAP_RADIUS) * 100;
const TILE_HEIGHT = FLAT_BAR_HEIGHT + 2 * DEVICE_PIXEL;
const CAP_OFFSET = (FLAT_BAR_HEIGHT - BAR_WIDTH) / 2;
const CAP_CENTERS = [TILE_HEIGHT / 2 - CAP_OFFSET, TILE_HEIGHT / 2 + CAP_OFFSET];

const roundCap = (color: string, centerY: number) =>
	`radial-gradient(circle ${CAP_RADIUS.toFixed(3)}px at 50% ${centerY.toFixed(3)}px, ${color} ${CAP_SOLID_UNTIL.toFixed(1)}%, transparent 100%)`;

const flatBars = (color: string, barPitch: number): ViewStyle => ({
	experimental_backgroundImage: CAP_CENTERS.map(centerY => roundCap(color, centerY)).join(', '),
	experimental_backgroundSize: `${barPitch}px ${TILE_HEIGHT.toFixed(3)}px`,
	experimental_backgroundPosition: 'left center',
	experimental_backgroundRepeat: 'repeat-x'
});

const FlatWaveform = () => {
	const { colors } = useTheme();
	const [barPitch, setBarPitch] = useState<number>();
	const onLayout = (event: LayoutChangeEvent) => {
		const width = Math.floor(event.nativeEvent.layout.width);
		setBarPitch(width / countBars(width, WAVEFORM_BAR_COUNT));
	};
	return (
		<View
			testID='waveform'
			style={[styles.track, barPitch ? flatBars(colors.badgeBackgroundLevel1, barPitch) : undefined]}
			onLayout={onLayout}
		/>
	);
};

export default FlatWaveform;
