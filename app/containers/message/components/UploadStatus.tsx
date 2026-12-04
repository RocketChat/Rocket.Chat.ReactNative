import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import I18n from '~/i18n';
import { CustomIcon } from '~/containers/CustomIcon';
import { useTheme } from '~/theme';
import sharedStyles from '~/views/Styles';

export interface IUploadStatus {
	progress: number;
	error: boolean;
	onCancel: () => void;
	onRetry: () => void;
}

const UploadStatusContext = createContext<IUploadStatus | null>(null);

export const UploadStatusProvider = ({ value, children }: { value: IUploadStatus; children: ReactNode }) => (
	<UploadStatusContext.Provider value={value}>{children}</UploadStatusContext.Provider>
);

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		maxWidth: 368
	},
	track: {
		flex: 1,
		height: 4,
		borderRadius: 2,
		overflow: 'hidden'
	},
	bar: {
		height: '100%',
		borderRadius: 2
	},
	errorText: {
		flex: 1,
		fontSize: 14,
		...sharedStyles.textRegular
	},
	retryText: {
		fontSize: 14,
		...sharedStyles.textMedium
	}
});

const UploadProgressBar = ({ progress, onCancel }: Pick<IUploadStatus, 'progress' | 'onCancel'>) => {
	const { colors } = useTheme();
	const width = useSharedValue(progress);

	useEffect(() => {
		width.set(withTiming(progress, { duration: 250 }));
	}, [progress, width]);

	const barStyle = useAnimatedStyle(() => ({ width: `${width.get()}%` }));

	return (
		<View
			style={styles.row}
			accessible
			accessibilityRole='progressbar'
			accessibilityLabel={I18n.t('Uploading')}
			accessibilityValue={{ min: 0, max: 100, now: progress }}
			testID='upload-status-progress'>
			<View style={[styles.track, { backgroundColor: colors.strokeExtraLight }]}>
				<Animated.View style={[styles.bar, { backgroundColor: colors.buttonBackgroundPrimaryDefault }, barStyle]} />
			</View>
			<CustomIcon
				accessible
				accessibilityLabel={I18n.t('Cancel_upload')}
				testID='upload-status-cancel'
				name='close'
				size={20}
				color={colors.fontSecondaryInfo}
				onPress={onCancel}
			/>
		</View>
	);
};

const UploadError = ({ onCancel, onRetry }: Pick<IUploadStatus, 'onCancel' | 'onRetry'>) => {
	const { colors } = useTheme();

	return (
		<View style={styles.row}>
			<CustomIcon name='warning' size={20} color={colors.buttonBackgroundDangerDefault} />
			<Text style={[styles.errorText, { color: colors.fontDanger }]} numberOfLines={1}>
				{I18n.t('Error_uploading')}
			</Text>
			<TouchableOpacity onPress={onRetry} testID='upload-status-retry' accessibilityRole='button'>
				<Text style={[styles.retryText, { color: colors.fontInfo }]}>{I18n.t('Try_again')}</Text>
			</TouchableOpacity>
			<CustomIcon
				accessible
				accessibilityLabel={I18n.t('Cancel_upload')}
				testID='upload-status-remove'
				name='close'
				size={20}
				color={colors.fontSecondaryInfo}
				onPress={onCancel}
			/>
		</View>
	);
};

const UploadStatus = () => {
	const status = useContext(UploadStatusContext);

	if (!status) {
		return null;
	}
	if (status.error) {
		return <UploadError onCancel={status.onCancel} onRetry={status.onRetry} />;
	}
	return <UploadProgressBar progress={status.progress} onCancel={status.onCancel} />;
};

export default UploadStatus;
