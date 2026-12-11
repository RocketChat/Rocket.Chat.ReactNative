import { createContext, useContext, useEffect } from 'react';
import {
	type AccessibilityActionEvent,
	type StyleProp,
	StyleSheet,
	Text,
	TouchableOpacity,
	View,
	type ViewStyle
} from 'react-native';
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

export const UploadStatusContext = createContext<IUploadStatus | null>(null);

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		maxWidth: 368,
		minHeight: 20
	},
	overMedia: {
		position: 'absolute',
		left: 8,
		right: 8,
		bottom: 8,
		paddingHorizontal: 8,
		paddingVertical: 6,
		borderRadius: 8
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
		<View style={[styles.track, { backgroundColor: colors.strokeExtraLight }]} testID='upload-status-progress'>
			<Animated.View style={[styles.bar, { backgroundColor: colors.buttonBackgroundPrimaryDefault }, barStyle]} />
		</View>
	);
};

const UploadError = ({ onRetry, overMedia }: Pick<IUploadStatus, 'onRetry'> & { overMedia: boolean }) => {
	const { colors } = useTheme();
	const errorColor = overMedia ? colors.fontPureWhite : colors.fontDanger;
	const retryColor = overMedia ? colors.fontPureWhite : colors.fontInfo;

	return (
		<>
			<CustomIcon name='warning' size={20} color={colors.buttonBackgroundDangerDefault} />
			<Text style={[styles.errorText, { color: errorColor }]} numberOfLines={1}>
				{I18n.t('Error_uploading')}
			</Text>
			<TouchableOpacity onPress={onRetry} testID='upload-status-retry' accessibilityRole='button'>
				<Text style={[styles.retryText, { color: retryColor }]}>{I18n.t('Try_again')}</Text>
			</TouchableOpacity>
		</>
	);
};

export const useUploadAccessibility = () => {
	const status = useContext(UploadStatusContext);
	if (!status) {
		return null;
	}
	const actions = status.error
		? [
				{ name: 'retryUpload', label: I18n.t('Try_again') },
				{ name: 'cancelUpload', label: I18n.t('Remove') }
			]
		: [{ name: 'cancelUpload', label: I18n.t('Cancel_upload') }];
	const label = status.error ? I18n.t('Error_uploading') : I18n.t('Uploading_progress', { progress: status.progress });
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

const UploadStatus = ({ overMedia = false, style }: { overMedia?: boolean; style?: StyleProp<ViewStyle> }) => {
	const status = useContext(UploadStatusContext);
	const { colors } = useTheme();

	if (!status) {
		return null;
	}
	const iconColor = overMedia ? colors.fontPureWhite : colors.fontSecondaryInfo;
	return (
		<View style={[styles.row, overMedia && [styles.overMedia, { backgroundColor: colors.overlayBackground }], style]}>
			{status.error ? (
				<UploadError onRetry={status.onRetry} overMedia={overMedia} />
			) : (
				<ProgressTrack progress={status.progress} />
			)}
			<CustomIcon
				accessible
				accessibilityRole='button'
				accessibilityLabel={status.error ? I18n.t('Remove') : I18n.t('Cancel_upload')}
				testID={status.error ? 'upload-status-remove' : 'upload-status-cancel'}
				name='close'
				size={20}
				color={iconColor}
				onPress={status.onCancel}
			/>
		</View>
	);
};

export default UploadStatus;
