import MaskedView from '@react-native-masked-view/masked-view';
import { type ComponentType, type ReactElement } from 'react';
import { View, type ViewProps } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '~/theme';
import styles from './styles';
import WaveformBar from './WaveformBar';
import { useWaveformBars } from './hooks/useWaveformBars';

const BarsMask = MaskedView as ComponentType<ViewProps & { maskElement: ReactElement }>;

interface IWaveform {
	peaks?: number[];
	progress: SharedValue<number>;
}

const Waveform = ({ peaks, progress }: IWaveform) => {
	const { colors } = useTheme();
	const { bars, maskKey, onLayout } = useWaveformBars(peaks);
	const playedStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.get() }] }));
	return (
		<BarsMask
			key={maskKey}
			testID='waveform'
			style={styles.track}
			onLayout={onLayout}
			maskElement={
				<View style={styles.bars}>
					{bars.map((peak, index) => (
						<WaveformBar key={index} peak={peak} />
					))}
				</View>
			}>
			<View style={[styles.unplayed, { backgroundColor: colors.badgeBackgroundLevel1 }]}>
				<Animated.View
					testID='waveform-played'
					style={[styles.played, { backgroundColor: colors.badgeBackgroundLevel2 }, playedStyle]}
				/>
			</View>
		</BarsMask>
	);
};

export default Waveform;
