import { Text, View } from 'react-native';

import i18n from '~/i18n';
import { useTheme } from '~/theme';
import FlatWaveform from '../Waveform/FlatWaveform';
import { keepTouchFromMessage } from './constants';
import { formatProgressLabel } from './formatMediaTime';
import styles from './styles';

const IdleSeek = () => {
	const { colors } = useTheme();
	return (
		<>
			<View
				testID='audio-seek'
				style={styles.seek}
				accessible
				accessibilityRole='adjustable'
				accessibilityLabel={i18n.t('Audio_position')}
				accessibilityState={{ disabled: true }}>
				<View testID='audio-seek-track' style={styles.seekTrack} onStartShouldSetResponder={keepTouchFromMessage}>
					<FlatWaveform />
				</View>
			</View>
			<Text testID='audio-time' numberOfLines={1} style={[styles.timeLabel, { color: colors.fontSecondaryInfo }]}>
				{formatProgressLabel(0, 0)}
			</Text>
		</>
	);
};

export default IdleSeek;
