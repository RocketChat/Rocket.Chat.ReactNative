import { useContext, useEffect, useState, type ReactElement } from 'react';
import { StyleSheet, type ImageStyle, type ViewStyle } from 'react-native';
import { Image, type ImageLoadEventData } from 'expo-image';
import { styled, View } from '@tamagui/core';
import axios from 'axios';

import MessageActionTouchable from './Touchable/MessageActionTouchable';
import { formatAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';
import { AppText } from '~/theme/tamagui/primitives';
import { type IUrl } from '~/definitions/IUrl';
import { WidthAwareContext } from './WidthAwareView';
import { useUrls } from '../stores/MessageStore';
import { useBaseUrl, useMessageUser } from '../stores/MessageRoomStore';
import { useSetting } from '~/lib/hooks/useSetting';
import { useLinkPressHandlers } from '~/lib/hooks/useLinkPressHandlers';

const styles = StyleSheet.create({
	loadingImage: {
		flex: 1
	}
});

const UrlButton = styled(MessageActionTouchable, {
	flex: 1,
	flexDirection: 'column',
	gap: 'x4',

	variants: {
		hasContent: {
			true: {
				backgroundColor: 'surfaceTint',
				borderColor: 'strokeLight',
				borderRadius: 'x4',
				borderWidth: 1,
				overflow: 'hidden'
			}
		}
	} as const
});

const TextContainer = styled(View, {
	flex: 1,
	flexDirection: 'column',
	padding: 'x12',
	justifyContent: 'flex-start',
	alignItems: 'flex-start'
});

const LoadingContainer = styled(View, {
	flex: 1,
	height: 150
});

const ImageFrame = styled(View, {
	variants: {
		bordered: {
			true: { borderColor: 'strokeLight', borderWidth: 1, borderRadius: 'x4' }
		}
	} as const
});

const UrlContent = ({ title, description }: { title: string; description: string }) => (
	<TextContainer>
		{title ? (
			<AppText weight='medium' fontSize='lg' color='fontInfo' numberOfLines={2}>
				{title}
			</AppText>
		) : null}
		{description ? (
			<AppText fontSize='lg' color='fontSecondaryInfo' numberOfLines={2}>
				{description}
			</AppText>
		) : null}
	</TextContainer>
);

type ImageDimensions = { width: number; height: number };

const getImageStyles = (dimensions: ImageDimensions, maxSize: number) => {
	const aspectRatio = dimensions.width / dimensions.height;
	const isWidthMeasured = maxSize > 0;
	const imageStyle: ImageStyle = {
		width: '100%',
		maxWidth: dimensions.width,
		aspectRatio: isWidthMeasured ? aspectRatio : Math.max(aspectRatio, 1),
		...(isWidthMeasured && { maxHeight: maxSize })
	};
	const containerStyle: ViewStyle = {
		overflow: 'hidden',
		alignItems: 'center',
		justifyContent: 'center',
		...(dimensions.width <= 64 && { width: 64 }),
		...(dimensions.height <= 64 && { height: 64 })
	};
	return { imageStyle, containerStyle };
};

export const UrlImage = ({
	image,
	hasContent,
	knownDimensions
}: {
	image: string;
	hasContent: boolean;
	knownDimensions?: Partial<ImageDimensions>;
}) => {
	const maxSize = useContext(WidthAwareContext);
	const [loadedDimensions, setLoadedDimensions] = useState<ImageDimensions | null>(null);
	const [failed, setFailed] = useState(false);
	const { width: knownWidth, height: knownHeight } = knownDimensions ?? {};
	const dimensions = knownWidth && knownHeight ? { width: knownWidth, height: knownHeight } : loadedDimensions;

	if (failed) {
		return null;
	}

	const onLoad = ({ source }: ImageLoadEventData) => setLoadedDimensions({ width: source.width, height: source.height });
	const onError = () => setFailed(true);

	if (!dimensions) {
		return (
			<LoadingContainer>
				<Image source={{ uri: image }} style={styles.loadingImage} contentFit='contain' onLoad={onLoad} onError={onError} />
			</LoadingContainer>
		);
	}

	const { imageStyle, containerStyle } = getImageStyles(dimensions, maxSize);

	return (
		<ImageFrame bordered={!hasContent} style={containerStyle}>
			<Image source={{ uri: image }} style={imageStyle} contentFit='contain' onError={onError} />
		</ImageFrame>
	);
};

const useImageUrl = (url: IUrl): string | null => {
	const baseUrl = useBaseUrl();
	const user = useMessageUser();
	const API_Embed = useSetting('API_Embed') as boolean;
	const [verifiedImageUrl, setVerifiedImageUrl] = useState<string | null>(null);

	useEffect(() => {
		if (url.image || !url.url || !API_Embed) return;
		const linkUrl = formatAttachmentUrl(url.url, user?.id ?? '', user?.token ?? '', baseUrl ?? '');
		axios
			.head(linkUrl)
			.then(response => {
				if (response.headers['content-type']?.startsWith?.('image/')) {
					setVerifiedImageUrl(linkUrl);
				}
			})
			.catch(() => {});
	}, [url.image, url.url, API_Embed, baseUrl, user?.id, user?.token]);

	return url.image ? formatAttachmentUrl(url.image, user?.id ?? '', user?.token ?? '', baseUrl ?? '') : verifiedImageUrl;
};

const Url = ({ url }: { url: IUrl }) => {
	const API_Embed = useSetting('API_Embed') as boolean;
	const imageUrl = useImageUrl(url);

	const { onPress, onLongPress } = useLinkPressHandlers(url.url);

	const hasContent = !!(url.title || url.description);

	if (!url || url?.ignoreParse || !API_Embed) {
		return null;
	}

	return (
		<UrlButton onPress={onPress} onLongPress={onLongPress} hasContent={hasContent}>
			<>
				{imageUrl ? (
					<UrlImage
						key={imageUrl}
						image={imageUrl}
						hasContent={hasContent}
						knownDimensions={{ width: url.imageWidth, height: url.imageHeight }}
					/>
				) : null}
				{hasContent ? <UrlContent title={url.title} description={url.description} /> : null}
			</>
		</UrlButton>
	);
};
const Urls = (): ReactElement[] | null => {
	const urls = useUrls();

	if (!urls || urls.length === 0) {
		return null;
	}

	return urls.map((url: IUrl) => <Url url={url} key={url.url} />);
};

export default Urls;
