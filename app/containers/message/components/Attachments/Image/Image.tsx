import { useContext, useEffect, useState } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { styled, useTheme, View } from '@tamagui/core';

import { isValidUrl } from '~/lib/methods/helpers/isValidUrl';
import { isTablet } from '~/lib/methods/helpers/deviceInfo';
import OverlayComponent from '~/containers/message/components/OverlayComponent';
import { type IMessageImage } from './definitions';
import { WidthAwareContext } from '~/containers/message/components/WidthAwareView';
import { useUserPreferences } from '~/lib/methods/userPreferences';
import { AUTOPLAY_GIFS_PREFERENCES_KEY } from '~/lib/constants/keys';
import ImageBadge from './ImageBadge';
import log from '~/lib/methods/helpers/log';
import { encodeAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';

const IMAGE_MIN_HEIGHT = isTablet ? 300 : 200;

const styles = StyleSheet.create({
	image: {
		width: '100%',
		minHeight: IMAGE_MIN_HEIGHT,
		borderRadius: 4,
		overflow: 'hidden'
	}
});

const ImagePlaceholder = styled(View, {
	width: '100%',
	minHeight: IMAGE_MIN_HEIGHT,
	borderRadius: 'x4',
	overflow: 'hidden',

	variants: {
		bordered: {
			true: { borderColor: 'strokeLight', borderWidth: 1 }
		}
	} as const
});

const ImageFrame = styled(View, {
	alignItems: 'center',
	justifyContent: 'center',
	borderColor: 'strokeLight',
	borderWidth: 1,
	borderRadius: 'x4',
	overflow: 'hidden'
});

const BadgeRow = styled(View, {
	position: 'absolute',
	bottom: 'x8',
	right: 'x8',
	flexDirection: 'row',
	gap: 'x8'
});

export const MessageImage = ({ uri, status, encrypted = false, imagePreview, imageType }: IMessageImage) => {
	const theme = useTheme();
	const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
	const [autoplayGifs] = useUserPreferences<boolean>(AUTOPLAY_GIFS_PREFERENCES_KEY, true);
	const maxSize = useContext(WidthAwareContext);
	const showImage = isValidUrl(uri) && imageDimensions.width && status === 'downloaded';
	const isGif = imageType === 'image/gif';

	useEffect(() => {
		if (status === 'downloaded') {
			Image.loadAsync(uri, {
				onError: e => {
					log(e);
				},
				maxHeight: 1000,
				maxWidth: 1000
			}).then(image => {
				setImageDimensions({ width: image.width, height: image.height });
			});
		}
	}, [uri, status]);

	const width = Math.min(imageDimensions.width, maxSize) || 0;
	const height = Math.min((imageDimensions.height * ((width * 100) / imageDimensions.width)) / 100, maxSize) || 0;
	const imageStyle = {
		width,
		height
	};

	const minimumFrameSize: ViewStyle = {
		...(imageDimensions.width <= 64 && { width: 64 }),
		...(imageDimensions.height <= 64 && { height: 64 })
	};

	const overlayBorderStyle: ViewStyle = {
		borderColor: theme.strokeLight.val,
		borderWidth: 1,
		borderRadius: 4,
		overflow: 'hidden'
	};

	if (encrypted && status === 'downloaded') {
		return (
			<>
				<ImagePlaceholder />
				<OverlayComponent loading={false} style={styles.image} iconName='encrypted' showBackground={true} />
			</>
		);
	}

	return (
		<>
			{showImage ? (
				<ImageFrame style={minimumFrameSize}>
					<Image autoplay={autoplayGifs} style={imageStyle} source={{ uri: encodeAttachmentUrl(uri) }} contentFit='cover' />
				</ImageFrame>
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
						<ImagePlaceholder bordered />
					)}
					<OverlayComponent
						loading={['loading', 'downloaded'].includes(status)}
						style={[styles.image, overlayBorderStyle]}
						iconName={status === 'to-download' ? 'arrow-down-circle' : 'loading'}
						showBackground={!imagePreview || !imageType}
					/>
				</>
			) : null}
			<BadgeRow>{isGif ? <ImageBadge title='GIF' /> : null}</BadgeRow>
		</>
	);
};
