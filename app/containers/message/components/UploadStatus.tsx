import { createContext, useContext, useEffect } from 'react';
import { type AccessibilityActionEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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

const COMPLETE_PROGRESS = 100;

export const UploadStatusContext = createContext<IUploadStatus | null>(null);

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		maxWidth: 368,
		minHeight: 20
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

const ProgressTrack = ({ progress }: { progress: number }) => {
	const { colors } = useTheme();
	const width = useSharedValue(progress);

	useEffect(() => {
		width.set(withTiming(progress, { duration: 250 }));
	}, [progress, width]);

	const barStyle = useAnimatedStyle(() => ({ width: `${width.get()}%` }));

	return (
		<View
			style={[styles.track, { backgroundColor: colors.strokeExtraLight }]}
			accessibilityRole='progressbar'
			accessibilityLabel={I18n.t('Uploading')}
			accessibilityValue={{ min: 0, max: COMPLETE_PROGRESS, now: progress }}
			testID='upload-status-progress'>
			<Animated.View style={[styles.bar, { backgroundColor: colors.buttonBackgroundPrimaryDefault }, barStyle]} />
		</View>
	);
};

const UploadError = ({ onRetry }: Pick<IUploadStatus, 'onRetry'>) => {
	const { colors } = useTheme();

	return (
		<>
			<CustomIcon name='warning' size={20} color={colors.buttonBackgroundDangerDefault} />
			<Text style={[styles.errorText, { color: colors.fontDanger }]} numberOfLines={1}>
				{I18n.t('Error_uploading')}
			</Text>
			<TouchableOpacity onPress={onRetry} testID='upload-status-retry' accessibilityRole='button'>
				<Text style={[styles.retryText, { color: colors.fontInfo }]}>{I18n.t('Try_again')}</Text>
			</TouchableOpacity>
		</>
	);
};

const canCancel = ({ error, progress }: IUploadStatus) => error || progress < COMPLETE_PROGRESS;

export const useUploadAccessibility = () => {
	const status = useContext(UploadStatusContext);
	if (!status) {
		return null;
	}
	const actions = [
		...(status.error ? [{ name: 'retryUpload', label: I18n.t('Try_again') }] : []),
		...(canCancel(status) ? [{ name: 'cancelUpload', label: I18n.t('Cancel_upload') }] : [])
	];
	const label = status.error ? I18n.t('Error_uploading') : `${I18n.t('Uploading')} ${status.progress}%`;
	const onAction = ({ nativeEvent }: AccessibilityActionEvent) => {
		if (nativeEvent.actionName === 'retryUpload') {
			status.onRetry();
		}
		if (nativeEvent.actionName === 'cancelUpload') {
			status.onCancel();
		}
	};
	return { actions, label, onAction };
};

const UploadStatus = () => {
	const status = useContext(UploadStatusContext);
	const { colors } = useTheme();

	if (!status) {
		return null;
	}
	return (
		<View style={styles.row}>
			{status.error ? <UploadError onRetry={status.onRetry} /> : <ProgressTrack progress={status.progress} />}
			{canCancel(status) ? (
				<CustomIcon
					accessible
					accessibilityLabel={I18n.t('Cancel_upload')}
					testID={status.error ? 'upload-status-remove' : 'upload-status-cancel'}
					name='close'
					size={20}
					color={colors.fontSecondaryInfo}
					onPress={status.onCancel}
				/>
			) : null}
		</View>
	);
};

export default UploadStatus;
