import { type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { type Root } from '@rocket.chat/message-parser';

import { type IUserMessage } from '~/definitions/IMessage';
import { type IAttachment } from '~/definitions/IAttachment';
import I18n from '~/i18n';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { fileDownload } from '~/lib/methods/helpers/fileDownload';
import EventEmitter from '~/lib/methods/helpers/events';
import { useTheme } from '~/theme';
import sharedStyles from '~/views/Styles';
import { CustomIcon } from '~/containers/CustomIcon';
import RCActivityIndicator from '~/containers/ActivityIndicator';
import { LISTENER } from '~/containers/Toast';
import Markdown from '~/containers/markdown';
import MessageActionTouchable from '../Touchable/MessageActionTouchable';
import { useMediaAutoDownload } from '~/containers/message/hooks/useMediaAutoDownload';
import { useMessageUser } from '~/containers/message/stores/MessageRoomStore';
import { useMessageId } from '~/containers/message/stores/MessageStore';
import { LOCAL_DOCUMENT_DIRECTORY, type TDownloadState } from '~/lib/methods/handleMediaDownload';
import { encodeAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';
import messageStyles from '~/containers/message/styles';
import { useVideoThumbnail } from '~/containers/message/hooks/useVideoThumbnail';

const SUPPORTED_TYPES = ['video/quicktime', 'video/mp4', ...(isIOS ? [] : ['video/3gp', 'video/mkv'])];
const isPlayable = (file: IAttachment) => !file.video_type || SUPPORTED_TYPES.includes(file.video_type);

const getThumbnailSource = ({ status, encrypted, file }: { status: TDownloadState; encrypted: boolean; file: IAttachment }) => {
	const localUri = file.title_link;
	if (!localUri || !LOCAL_DOCUMENT_DIRECTORY || !localUri.startsWith(LOCAL_DOCUMENT_DIRECTORY)) {
		return null;
	}
	return status === 'downloaded' && !encrypted && isPlayable(file) ? localUri : null;
};

const styles = StyleSheet.create({
	cancelContainer: {
		position: 'absolute',
		top: 8,
		right: 8
	},
	text: {
		...sharedStyles.textRegular,
		fontSize: 12
	},
	frame: {
		...StyleSheet.absoluteFill,
		borderWidth: 1,
		borderRadius: 4
	},
	indicator: {
		...StyleSheet.absoluteFill,
		alignItems: 'center',
		justifyContent: 'center'
	},
	playGlass: {
		width: 44,
		height: 44,
		borderRadius: 22,
		alignItems: 'center',
		justifyContent: 'center'
	},
	playIconShadow: {
		shadowColor: '#000',
		shadowOpacity: 0.5,
		shadowOffset: { width: 0, height: 1 },
		shadowRadius: 4,
		filter: [{ dropShadow: { offsetX: 0, offsetY: 1, standardDeviation: 4, color: 'rgba(0, 0, 0, 0.5)' } }]
	}
});

const hasLiquidGlass = isLiquidGlassAvailable();

interface IMessageVideo {
	file: IAttachment;
	showAttachment?: (file: IAttachment) => void;
	author?: IUserMessage;
	msg?: string;
	md?: Root;
}

const CancelIndicator = () => {
	const { colors } = useTheme();
	return (
		<View style={styles.cancelContainer}>
			<Text style={[styles.text, { color: colors.fontSecondaryInfo }]}>{I18n.t('Cancel')}</Text>
		</View>
	);
};

const PlayBadge = ({ overFrame }: { overFrame: boolean }) => {
	const { colors } = useTheme();
	const iconColor = overFrame ? colors.fontPureWhite : colors.fontDefault;
	if (hasLiquidGlass) {
		return (
			<GlassView style={styles.playGlass} glassEffectStyle='clear' colorScheme='dark'>
				<CustomIcon name='play-shape-filled' size={26} color={iconColor} />
			</GlassView>
		);
	}
	return <CustomIcon name='play-filled' size={54} color={iconColor} style={overFrame ? styles.playIconShadow : undefined} />;
};

const StatusIndicator = ({
	status,
	encrypted,
	overFrame
}: {
	status: TDownloadState;
	encrypted: boolean;
	overFrame: boolean;
}) => {
	if (status === 'loading') {
		return <RCActivityIndicator size={54} />;
	}
	if (status !== 'downloaded') {
		return <CustomIcon name='arrow-down-circle' size={54} />;
	}
	if (encrypted) {
		return <CustomIcon name='encrypted' size={54} />;
	}
	return <PlayBadge overFrame={overFrame} />;
};

const Thumbnail = ({ status, encrypted = false, file }: { status: TDownloadState; encrypted: boolean; file: IAttachment }) => {
	const { colors } = useTheme();
	const messageId = useMessageId();
	const thumbnailUri = useVideoThumbnail(getThumbnailSource({ status, encrypted, file }), messageId);
	const frameStyle = [styles.frame, { borderColor: colors.strokeLight }];

	return (
		<>
			<View style={[frameStyle, { backgroundColor: colors.surfaceNeutral }]} />
			{thumbnailUri ? (
				<Image
					source={{ uri: encodeAttachmentUrl(thumbnailUri) }}
					style={frameStyle}
					contentFit='cover'
					enforceEarlyResizing
					recyclingKey={thumbnailUri}
				/>
			) : null}
			<View style={styles.indicator}>
				<StatusIndicator status={status} encrypted={encrypted} overFrame={!!thumbnailUri} />
			</View>
			{status === 'loading' ? <CancelIndicator /> : null}
		</>
	);
};

const Video = ({ file, showAttachment, author, msg, md }: IMessageVideo): ReactElement | null => {
	const user = useMessageUser();
	const { status, onPress, url, isEncrypted, currentFile } = useMediaAutoDownload({ file, author, showAttachment });

	const _onPress = async () => {
		if (!isPlayable(currentFile)) {
			if (isIOS) {
				EventEmitter.emit(LISTENER, { message: I18n.t('Unsupported_format') });
			} else {
				await downloadVideoToGallery(url);
			}
			return;
		}
		onPress();
	};

	const downloadVideoToGallery = async (uri: string) => {
		try {
			const fileDownloaded = await fileDownload(uri, file);
			if (fileDownloaded) {
				EventEmitter.emit(LISTENER, { message: I18n.t('saved_to_gallery') });
			}
		} catch (error) {
			EventEmitter.emit(LISTENER, { message: I18n.t('error-save-video') });
		}
	};

	return (
		<View style={{ gap: 4 }}>
			{msg ? <Markdown msg={msg} md={md} username={user?.username} /> : null}
			<MessageActionTouchable onPress={_onPress} style={messageStyles.image}>
				<Thumbnail status={status} encrypted={isEncrypted} file={currentFile} />
			</MessageActionTouchable>
		</View>
	);
};

export default Video;
