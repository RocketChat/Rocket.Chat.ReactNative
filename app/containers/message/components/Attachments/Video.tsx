import { type ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { type IUserMessage } from '~/definitions/IMessage';
import { type IAttachment } from '~/definitions/IAttachment';
import I18n from '~/i18n';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import { fileDownload } from '~/lib/methods/helpers/fileDownload';
import EventEmitter from '~/lib/methods/helpers/events';
import { useTheme } from '~/theme';
import sharedStyles from '~/views/Styles';
import { CustomIcon, type TIconsName } from '~/containers/CustomIcon';
import { LISTENER } from '~/containers/Toast';
import Markdown from '~/containers/markdown';
import MessageActionTouchable from '../Touchable/MessageActionTouchable';
import { useMediaAutoDownload } from '~/containers/message/hooks/useMediaAutoDownload';
import { useMessageUser } from '~/containers/message/stores/MessageRoomStore';
import BlurComponent from '../OverlayComponent';
import { LOCAL_DOCUMENT_DIRECTORY, type TDownloadState } from '~/lib/methods/handleMediaDownload';
import { encodeAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';
import messageStyles from '~/containers/message/styles';
import { useVideoThumbnail } from '~/containers/message/hooks/useVideoThumbnail';

const SUPPORTED_TYPES = ['video/quicktime', 'video/mp4', ...(isIOS ? [] : ['video/3gp', 'video/mkv'])];
const isTypeSupported = (type: string) => SUPPORTED_TYPES.indexOf(type) !== -1;

const getThumbnailSource = ({ status, encrypted, file }: { status: TDownloadState; encrypted: boolean; file: IAttachment }) => {
	const localUri = file.title_link;
	if (!localUri || !LOCAL_DOCUMENT_DIRECTORY || !localUri.startsWith(LOCAL_DOCUMENT_DIRECTORY)) {
		return null;
	}
	const isSupported = !file.video_type || isTypeSupported(file.video_type);
	return status === 'downloaded' && !encrypted && isSupported ? localUri : null;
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
	playIndicator: {
		...StyleSheet.absoluteFill,
		alignItems: 'center',
		justifyContent: 'center'
	},
	playBackground: {
		width: 64,
		height: 64,
		borderRadius: 32,
		alignItems: 'center',
		justifyContent: 'center'
	}
});

interface IMessageVideo {
	file: IAttachment;
	showAttachment?: (file: IAttachment) => void;
	author?: IUserMessage;
	msg?: string;
}

const CancelIndicator = () => {
	const { colors } = useTheme();
	return (
		<View style={styles.cancelContainer}>
			<Text style={[styles.text, { color: colors.fontSecondaryInfo }]}>{I18n.t('Cancel')}</Text>
		</View>
	);
};

const VideoFrame = ({ uri }: { uri: string }) => {
	const { colors } = useTheme();
	return (
		<>
			<Image
				source={{ uri: encodeAttachmentUrl(uri) }}
				style={[messageStyles.image, { borderColor: colors.strokeLight, borderWidth: 1 }]}
				contentFit='cover'
				recyclingKey={uri}
			/>
			<View style={styles.playIndicator}>
				<View style={[styles.playBackground, { backgroundColor: colors.overlayBackground }]}>
					<CustomIcon name='play-filled' size={40} color={colors.fontPureWhite} />
				</View>
			</View>
		</>
	);
};

const Thumbnail = ({ status, encrypted = false, file }: { status: TDownloadState; encrypted: boolean; file: IAttachment }) => {
	const { colors } = useTheme();
	const thumbnailUri = useVideoThumbnail(getThumbnailSource({ status, encrypted, file }));
	if (thumbnailUri) {
		return <VideoFrame uri={thumbnailUri} />;
	}
	let icon: TIconsName = status === 'downloaded' ? 'play-filled' : 'arrow-down-circle';
	if (encrypted && status === 'downloaded') {
		icon = 'encrypted';
	}

	return (
		<>
			<BlurComponent
				iconName={icon}
				loading={status === 'loading'}
				style={[messageStyles.image, { borderColor: colors.strokeLight, borderWidth: 1 }]}
			/>
			{status === 'loading' ? <CancelIndicator /> : null}
		</>
	);
};

const Video = ({ file, showAttachment, author, msg }: IMessageVideo): ReactElement | null => {
	const user = useMessageUser();
	const { status, onPress, url, isEncrypted, currentFile } = useMediaAutoDownload({ file, author, showAttachment });

	const _onPress = async () => {
		if (currentFile.video_type && !isTypeSupported(currentFile.video_type)) {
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
			{msg ? <Markdown msg={msg} username={user?.username} /> : null}
			<MessageActionTouchable onPress={_onPress} style={messageStyles.image}>
				<Thumbnail status={status} encrypted={isEncrypted} file={currentFile} />
			</MessageActionTouchable>
		</View>
	);
};

export default Video;
