import { View } from 'react-native';

import FlatWaveform from '../Waveform/FlatWaveform';
import { formatProgressLabel } from './formatMediaTime';
import { seekBaseAccessibility } from './hooks/useSeekAccessibility';
import { SeekTimeLabel, SeekTrack } from './SeekParts';
import styles from './styles';

const IdleSeek = () => (
	<>
		<View testID='audio-seek' style={styles.seek} {...seekBaseAccessibility()} accessibilityState={{ disabled: true }}>
			<SeekTrack>
				<FlatWaveform />
			</SeekTrack>
		</View>
		<SeekTimeLabel label={formatProgressLabel(0, 0)} />
	</>
);

export default IdleSeek;
