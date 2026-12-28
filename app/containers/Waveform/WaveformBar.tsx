import { View } from 'react-native';

import styles from './styles';

export const MIN_BAR_HEIGHT = 0.12;

const WaveformBar = ({ peak }: { peak: number }) => (
	<View style={[styles.bar, { height: `${Math.max(peak, MIN_BAR_HEIGHT) * 100}%` }]} />
);

export default WaveformBar;
