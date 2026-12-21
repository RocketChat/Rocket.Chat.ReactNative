import { type ReactNode } from 'react';
import { type LayoutChangeEvent, Text, View } from 'react-native';

import { useTheme } from '~/theme';
import { keepTouchFromMessage } from './constants';
import styles from './styles';

export const SeekTrack = ({ onLayout, children }: { onLayout?: (event: LayoutChangeEvent) => void; children: ReactNode }) => (
	<View testID='audio-seek-track' style={styles.seekTrack} onLayout={onLayout} onStartShouldSetResponder={keepTouchFromMessage}>
		{children}
	</View>
);

export const SeekTimeLabel = ({ label }: { label: string }) => {
	const { colors } = useTheme();
	return (
		<Text testID='audio-time' numberOfLines={1} style={[styles.timeLabel, { color: colors.fontSecondaryInfo }]}>
			{label}
		</Text>
	);
};
