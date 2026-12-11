import { useContext, useEffect, useState } from 'react';
import { View, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';

import { isValidUrl } from '~/lib/methods/helpers/isValidUrl';
import { useTheme } from '~/theme';
import styles from '~/containers/message/styles';
import OverlayComponent from '~/containers/message/components/OverlayComponent';
import { type IMessageImage } from './definitions';
import { WidthAwareContext } from '~/containers/message/components/WidthAwareView';
import { useUserPreferences } from '~/lib/methods/userPreferences';
import { AUTOPLAY_GIFS_PREFERENCES_KEY } from '~/lib/constants/keys';
import ImageBadge from './ImageBadge';
import log from '~/lib/methods/helpers/log';
import { encodeAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';
import UploadStatus from '~/containers/message/components/UploadStatus';

const NO_DIMENSIONS = { width: 0, height: 0 };

export const MessageImage = ({ uri, status, encrypted = false, imagePreview, imageType, knownDimensions }: IMessageImage) => {
	const { colors } = useTheme();
	const knownSize =
		knownDimensions?.width && knownDimensions?.height ? { width: knownDimensions.width, height: knownDimensions.height } : null;
	const [measuredDimensions, setMeasuredDimensions] = useState(knownSize ?? NO_DIMENSIONS);
	const [autoplayGifs] = useUserPreferences<boolean>(AUTOPLAY_GIFS_PREFERENCES_KEY, true);
	const maxSize = useContext(WidthAwareContext);
	const hasKnownDimensions = !!knownSize;
	const imageDimensions = knownSize ?? measuredDimensions;
	const showImage = isValidUrl(uri) && imageDimensions.width && status === 'downloaded';
	const isGif = imageType === 'image/gif';

	useEffect(() => {
		if (status === 'downloaded' && !hasKnownDimensions) {
			Image.loadAsync(uri, {
				onError: e => {
					log(e);
				},
				maxHeight: 1000,
				maxWidth: 1000
			}).then(image => {
				setMeasuredDimensions({ width: image.width, height: image.height });
			});
		}
	}, [uri, status, hasKnownDimensions]);

	const scale = Math.min(1, maxSize / imageDimensions.width, maxSize / imageDimensions.height) || 0;
	const imageStyle = {
		width: imageDimensions.width * scale,
		height: imageDimensions.height * scale
	};

	const containerStyle: ViewStyle = {
		alignItems: 'center',
		justifyContent: 'center',
		...(imageDimensions.width <= 64 && { width: 64 }),
		...(imageDimensions.height <= 64 && { height: 64 })
	};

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
			{showImage ? (
				<View style={[containerStyle, borderStyle]}>
					<Image
						autoplay={autoplayGifs}
						style={imageStyle}
						source={{ uri: encodeAttachmentUrl(uri) }}
						contentFit='cover'
						cachePolicy='memory-disk'
					/>
					<UploadStatus overMedia />
				</View>
			) : null}
			{['loading', 'to-download'].includes(status) || (status === 'downloaded' && !showImage) ? (
				<>
					{imagePreview && imageType && !encrypted ? (
						<Image
							autoplay={autoplayGifs}
							style={styles.image}
							source={{ uri: `data:${imageType};base64,${imagePreview}` }}
							contentFit='cover'
						/>
					) : (
						<View style={[styles.image, borderStyle]} />
					)}
					<OverlayComponent
						loading={['loading', 'downloaded'].includes(status)}
						style={[styles.image, borderStyle]}
						iconName={status === 'to-download' ? 'arrow-down-circle' : 'loading'}
						showBackground={!imagePreview || !imageType}
					/>
					<UploadStatus overMedia />
				</>
			) : null}
			<View style={styles.badgeContainer}>{isGif ? <ImageBadge title='GIF' /> : null}</View>
		</>
	);
};
