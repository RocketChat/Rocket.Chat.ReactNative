import { useEffect, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useSyncLayout } from '@legendapp/list/react-native';

import { isValidUrl } from '~/lib/methods/helpers/isValidUrl';
import { useTheme } from '~/theme';
import styles from '~/containers/message/styles';
import OverlayComponent from '~/containers/message/components/OverlayComponent';
import { type IMessageImage } from './definitions';
import { useUserPreferences } from '~/lib/methods/userPreferences';
import { AUTOPLAY_GIFS_PREFERENCES_KEY } from '~/lib/constants/keys';
import ImageBadge from './ImageBadge';
import log from '~/lib/methods/helpers/log';
import { encodeAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';

const useImageDimensions = ({ uri, status, encrypted, dimensions }: IMessageImage) => {
	const syncLayout = useSyncLayout();
	const [decoded, setDecoded] = useState<{ uri: string; width: number; height: number }>();
	const { width = 0, height = 0 } = dimensions ?? {};
	const hasDimensions = width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height);
	const needsDecode = !encrypted && !hasDimensions && status === 'downloaded' && isValidUrl(uri) && decoded?.uri !== uri;
	useEffect(() => {
		if (!needsDecode) return;
		let active = true;
		Image.loadAsync(uri, { maxHeight: 1000, maxWidth: 1000 })
			.then(image => {
				if (!active) return;
				setDecoded({ uri, width: image.width, height: image.height });
				syncLayout();
			})
			.catch(log);
		return () => {
			active = false;
		};
	}, [uri, needsDecode, syncLayout]);

	if (encrypted) return;
	if (hasDimensions) return { width, height };
	if (decoded?.uri === uri && decoded.width > 0 && decoded.height > 0) return decoded;
};

const getImageLayout = (dimensions?: { width: number; height: number }) => {
	if (!dimensions) return { frame: styles.image, content: styles.image, contentFit: 'cover' as const };
	const { width, height } = dimensions;
	const frame: ViewStyle = {
		maxWidth: '100%',
		width: '100%',
		aspectRatio: Math.max(1, width / height),
		maxHeight: Math.max(64, height),
		minHeight: 64,
		alignItems: 'center'
	};
	const content: ViewStyle = { width: '100%', height: '100%', maxWidth: Math.max(64, width) };
	return { frame, content, contentFit: width >= height || width < 64 ? ('contain' as const) : ('cover' as const) };
};

export const MessageImage = (props: IMessageImage) => {
	const { uri, status, encrypted, imagePreview, imageType } = props;
	const { colors } = useTheme();
	const dimensions = useImageDimensions(props);
	const [autoplayGifs] = useUserPreferences<boolean>(AUTOPLAY_GIFS_PREFERENCES_KEY, true);
	const showImage = dimensions && status === 'downloaded' && isValidUrl(uri);
	const isGif = imageType === 'image/gif';
	const preview = imagePreview && imageType && !encrypted ? { uri: `data:${imageType};base64,${imagePreview}` } : undefined;
	const { frame, content, contentFit } = getImageLayout(dimensions);
	const borderStyle: ViewStyle = {
		borderColor: colors.strokeLight,
		borderWidth: 1,
		borderRadius: 4,
		overflow: 'hidden'
	};

	if (encrypted && status === 'downloaded') {
		return (
			<>
				<View style={styles.image} />
				<OverlayComponent loading={false} style={styles.image} iconName='encrypted' showBackground={true} />
			</>
		);
	}

	return (
		<>
			<View style={frame}>
				<View style={[content, borderStyle]}>
					{showImage || preview ? (
						<Image
							autoplay={autoplayGifs}
							style={StyleSheet.absoluteFill}
							placeholder={preview}
							placeholderContentFit={contentFit}
							source={showImage ? { uri: encodeAttachmentUrl(uri) } : undefined}
							contentFit={contentFit}
							transition={{ duration: 100, skipOnCacheHit: 'all' }}
						/>
					) : null}
					{!showImage ? (
						<OverlayComponent
							loading={status !== 'to-download'}
							style={StyleSheet.absoluteFill}
							iconName={status === 'to-download' ? 'arrow-down-circle' : 'loading'}
							showBackground={!preview}
						/>
					) : null}
				</View>
			</View>
			<View style={styles.badgeContainer}>{isGif ? <ImageBadge title='GIF' /> : null}</View>
		</>
	);
};
