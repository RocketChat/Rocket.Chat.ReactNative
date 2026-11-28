import { CameraRoll } from '@react-native-camera-roll/camera-roll';
import { useHeaderHeight } from '@react-navigation/elements';
import { useCallback, useLayoutEffect, useState, type Dispatch, type SetStateAction, type ReactElement } from 'react';
import { PermissionsAndroid, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shallowEqual } from 'react-redux';
import * as FileSystem from 'expo-file-system/legacy';

import { isImageBase64 } from '../lib/methods/isImageBase64';
import RCActivityIndicator from '../containers/ActivityIndicator';
import AltTextLabel from '../containers/AltTextLabel';
import { headerLeftCloseModal, headerRightActions } from '~/lib/methods/helpers/navigation/headerActions';
import { ImageViewer } from '../containers/ImageViewer/ImageViewer';
import VideoPlayer from '../containers/VideoPlayer';
import { LISTENER } from '../containers/Toast';
import { type IAttachment } from '../definitions/IAttachment';
import I18n from '../i18n';
import { useAltTextSupported } from '../lib/hooks/useAltTextSupported';
import { useAppSelector } from '../lib/hooks/useAppSelector';
import { useAppNavigation, useAppRoute } from '../lib/hooks/navigation';
import { encodeAttachmentUrl, formatAttachmentUrl } from '../lib/methods/helpers/formatAttachmentUrl';
import { isAndroid } from '../lib/methods/helpers/deviceInfo';
import { fileDownload } from '../lib/methods/helpers/fileDownload';
import EventEmitter from '../lib/methods/helpers/events';
import { getUserSelector } from '../selectors/login';
import { type TNavigation } from '../stacks/stackType';
import { LOCAL_DOCUMENT_DIRECTORY, getFilename } from '../lib/methods/handleMediaDownload';
import { type TMediaSharedTransition } from '~/lib/animations/mediaSharedTransition';
import { FocusedSharedTransitionBoundary } from '~/containers/FocusedSharedTransitionBoundary';
import { type TSwipeToDismiss } from '~/lib/hooks/useSwipeToDismiss';

const styles = StyleSheet.create({
	container: {
		flex: 1
	}
});

const RenderContent = ({
	setLoading,
	attachment,
	altText,
	sharedTransition,
	swipeToDismiss
}: {
	setLoading: Dispatch<SetStateAction<boolean>>;
	attachment: IAttachment;
	altText?: string;
	sharedTransition?: TMediaSharedTransition;
	swipeToDismiss: TSwipeToDismiss;
}) => {
	const insets = useSafeAreaInsets();
	const { width, height } = useWindowDimensions();
	const headerHeight = useHeaderHeight();
	const { baseUrl, user } = useAppSelector(
		state => ({
			baseUrl: state.server.server,
			user: { id: getUserSelector(state).id, token: getUserSelector(state).token }
		}),
		shallowEqual
	);

	if (attachment.image_url) {
		const url = formatAttachmentUrl(attachment.title_link || attachment.image_url, user.id, user.token, baseUrl);
		const uri = encodeAttachmentUrl(url);
		const isAnimated = attachment.image_type === 'image/gif' || /\.gif(\?|$)/i.test(url);
		return (
			<ImageViewer
				uri={uri}
				onLoadEnd={() => setLoading(false)}
				width={width}
				height={height - insets.top - insets.bottom - (headerHeight || 0)}
				altText={altText}
				isAnimated={isAnimated}
				sharedTransitionTag={sharedTransition?.tag}
				initialImageSize={sharedTransition?.mediaSize}
				swipeToDismiss={swipeToDismiss}
			/>
		);
	}
	if (attachment.video_url) {
		return (
			<VideoPlayer
				attachment={attachment}
				user={user}
				baseUrl={baseUrl}
				setLoading={setLoading}
				sharedTransitionTag={sharedTransition?.tag}
				swipeToDismiss={swipeToDismiss}
			/>
		);
	}
	return null;
};

const AttachmentView = (): ReactElement => {
	const navigation = useAppNavigation<TNavigation, 'AttachmentView'>();
	const {
		params: { attachment, sharedTransition }
	} = useAppRoute<TNavigation, 'AttachmentView'>();
	const [loading, setLoading] = useState(true);
	const dismissProgress = useSharedValue(0);
	const swipeToDismiss = { progress: dismissProgress, onDismiss: () => navigation.goBack() };
	const isAltTextSupported = useAltTextSupported();
	const altText = isAltTextSupported && attachment.image_url ? attachment.description || attachment.altText : undefined;

	const { baseUrl, user, Allow_Save_Media_to_Gallery } = useAppSelector(
		state => ({
			baseUrl: state.server.server,
			user: { id: getUserSelector(state).id, token: getUserSelector(state).token },
			Allow_Save_Media_to_Gallery: (state.settings.Allow_Save_Media_to_Gallery as boolean) ?? true
		}),
		shallowEqual
	);

	const getTitle = useCallback(() => {
		const { image_url, video_url, title_link, title } = attachment;

		if (title) {
			try {
				return decodeURI(title);
			} catch {
				return title;
			}
		}

		const url = image_url ?? video_url ?? title_link;
		if (!url) return '';

		const parts = url.split('/');
		return parts.at(-1);
	}, [attachment]);

	const handleSave = useCallback(async () => {
		const { title_link, image_url, image_type, video_url, video_type } = attachment;
		// When the attachment is a video, the video_url refers to local file and the title_link to the link
		const url = video_url || title_link || image_url;

		if (!url) {
			return;
		}

		if (isAndroid) {
			const rationale = {
				title: I18n.t('Write_External_Permission'),
				message: I18n.t('Write_External_Permission_Message'),
				buttonPositive: 'Ok'
			};
			const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE, rationale);
			if (!(result || result === PermissionsAndroid.RESULTS.GRANTED)) {
				return;
			}
		}

		setLoading(true);
		try {
			if (LOCAL_DOCUMENT_DIRECTORY && url.startsWith(LOCAL_DOCUMENT_DIRECTORY)) {
				await CameraRoll.save(url, { album: 'Rocket.Chat' });
			} else {
				const mediaAttachment = formatAttachmentUrl(url, user.id, user.token, baseUrl);
				let filename = '';
				if (image_url) {
					filename = getFilename({ title: attachment.title, type: 'image', mimeType: image_type, url });
				} else {
					filename = getFilename({ title: attachment.title, type: 'video', mimeType: video_type, url });
				}
				const file = await fileDownload(mediaAttachment, {}, filename);
				await CameraRoll.save(file, { album: 'Rocket.Chat' });
				FileSystem.deleteAsync(file, { idempotent: true });
			}
			EventEmitter.emit(LISTENER, { message: I18n.t('saved_to_gallery') });
		} catch (e) {
			EventEmitter.emit(LISTENER, { message: I18n.t(image_url ? 'error-save-image' : 'error-save-video') });
		}
		setLoading(false);
	}, [attachment, baseUrl, user.id, user.token]);

	useLayoutEffect(() => {
		const title = getTitle();
		navigation.setOptions({
			title: title || '',
			...headerLeftCloseModal(navigation, 'close-attachment-view'),
			...headerRightActions(
				Allow_Save_Media_to_Gallery && !isImageBase64(attachment.image_url)
					? [{ label: I18n.t('Save'), icon: 'download', testID: 'save-image', onPress: handleSave }]
					: []
			)
		});
	}, [Allow_Save_Media_to_Gallery, attachment.image_url, getTitle, handleSave, navigation]);

	return (
		<View style={styles.container}>
			<FocusedSharedTransitionBoundary>
				<RenderContent
					key={attachment.title_link || attachment.image_url || attachment.video_url}
					attachment={attachment}
					setLoading={setLoading}
					altText={altText}
					sharedTransition={sharedTransition}
					swipeToDismiss={swipeToDismiss}
				/>
			</FocusedSharedTransitionBoundary>

			{altText ? (
				<View style={{ position: 'absolute', bottom: 20, left: 0, right: 0 }}>
					<AltTextLabel testID='attachment-view-alt-text-label' altText={altText} />
				</View>
			) : null}
			{loading ? <RCActivityIndicator absolute size='large' /> : null}
		</View>
	);
};

export default AttachmentView;
