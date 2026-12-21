import { View } from 'react-native';

import i18n from '~/i18n';
import FlatWaveform from '../Waveform/FlatWaveform';
import { formatProgressLabel } from './formatMediaTime';
import { SeekTimeLabel, SeekTrack } from './SeekParts';
import styles from './styles';

const IdleSeek = () => (
	<>
		<View
			testID='audio-seek'
			style={styles.seek}
			accessible
			accessibilityRole='adjustable'
			accessibilityLabel={i18n.t('Audio_position')}
			accessibilityState={{ disabled: true }}>
			<SeekTrack>
				<FlatWaveform />
			</SeekTrack>
		</View>
		<SeekTimeLabel label={formatProgressLabel(0, 0)} />
	</>
);

export default IdleSeek;
