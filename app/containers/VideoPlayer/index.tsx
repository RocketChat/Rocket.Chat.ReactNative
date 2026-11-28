import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, type Dispatch, type SetStateAction, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useEventListener } from 'expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { styles } from './styles';
import { useAppNavigation } from '~/lib/hooks/navigation';
import I18n from '~/i18n';
import { type IAttachment } from '~/definitions/IAttachment';
import { formatAttachmentUrl, encodeAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import { MediaTransitionBackdrop } from '~/containers/MediaTransitionBackdrop';
import { type TSwipeToDismiss, useSwipeToDismiss } from '~/lib/hooks/useSwipeToDismiss';
import { useTheme } from '~/theme';

interface IVideoPlayerProps {
	attachment: IAttachment;
	user: { id: string; token: string };
	baseUrl: string;
	setLoading: Dispatch<SetStateAction<boolean>>;
	sharedTransitionTag?: string;
	swipeToDismiss?: TSwipeToDismiss;
}

const VideoPlayer = ({
	attachment,
	user,
	baseUrl,
	setLoading,
	sharedTransitionTag,
	swipeToDismiss
}: IVideoPlayerProps): ReactElement => {
	const navigation = useAppNavigation();
	const hasHandledErrorRef = useRef(false);
	const { bottom } = useSafeAreaInsets();
	const { colors } = useTheme();
	const { gesture, contentStyle, backdropStyle } = useSwipeToDismiss(swipeToDismiss);

	const url = formatAttachmentUrl(attachment.title_link || attachment.video_url, user.id, user.token, baseUrl);
	const uri = encodeAttachmentUrl(url);

	const player = useVideoPlayer(uri, player => {
		player.play();
	});

	useEventListener(player, 'statusChange', ({ status }) => {
		if (status === 'readyToPlay') {
			setLoading(false);
		} else if (status === 'error' && !hasHandledErrorRef.current) {
			hasHandledErrorRef.current = true;
			setLoading(false);
			showErrorAlert(I18n.t('There_was_an_error_while_playing_video'), I18n.t('Error'));
			navigation.goBack();
		}
	});

	useEffect(() => {
		hasHandledErrorRef.current = false;
	}, [uri]);

	useEffect(() => {
		const blurSub = navigation.addListener('blur', () => {
			player.pause();
		});
		return () => {
			blurSub();
		};
	}, [navigation, player]);

	return (
		<View style={[styles.container, { paddingBottom: bottom }]}>
			<Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.surfaceRoom }, backdropStyle]} />
			<GestureDetector gesture={gesture}>
				<Animated.View style={[styles.container, contentStyle]}>
					<MediaTransitionBackdrop sharedTransitionTag={sharedTransitionTag} />
					<VideoView
						player={player}
						style={styles.container}
						contentFit='contain'
						nativeControls
						fullscreenOptions={{ enable: true }}
						allowsPictureInPicture
					/>
				</Animated.View>
			</GestureDetector>
		</View>
	);
};

export default VideoPlayer;
