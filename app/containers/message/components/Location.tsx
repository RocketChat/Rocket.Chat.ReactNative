import { useContext, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import MessageActionTouchable from './Touchable/MessageActionTouchable';
import { WidthAwareContext } from './WidthAwareView';
import { useLocation } from '../stores/MessageStore';
import { useBaseUrl } from '../stores/MessageRoomStore';
import { useSetting } from '~/lib/hooks/useSetting';
import { useTheme } from '~/theme';
import { CustomIcon } from '~/containers/CustomIcon';
import I18n from '~/i18n';
import { buildStaticMapUrl, getLocationCoordinates, openLocationInMaps } from '~/lib/methods/helpers/location';
import sharedStyles from '~/views/Styles';

const MAP_MAX_WIDTH = 640;
const MAP_ASPECT_RATIO = 5 / 3;

const styles = StyleSheet.create({
	card: {
		borderWidth: 1,
		borderRadius: 4,
		overflow: 'hidden'
	},
	image: {
		width: '100%',
		aspectRatio: MAP_ASPECT_RATIO
	},
	link: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		padding: 12
	},
	linkText: {
		fontSize: 16,
		...sharedStyles.textMedium
	}
});

export const Location = () => {
	const location = useLocation();
	const coordinates = getLocationCoordinates(location);
	const apiKey = ((useSetting('MapView_GMapsAPIKey') as string | undefined) ?? '').trim();
	const baseUrl = useBaseUrl();
	const maxSize = useContext(WidthAwareContext);
	const { colors } = useTheme();
	const [failedImageUri, setFailedImageUri] = useState<string | null>(null);

	if (!coordinates) {
		return null;
	}

	const label = I18n.t('Shared_location');
	const width = Math.min(maxSize, MAP_MAX_WIDTH);
	const height = Math.round(width / MAP_ASPECT_RATIO);
	const imageUri = apiKey ? buildStaticMapUrl({ ...coordinates, apiKey, width, height }) : '';
	const showImage = !!imageUri && imageUri !== failedImageUri;
	const referer = `${baseUrl.replace(/\/+$/, '')}/`;

	return (
		<MessageActionTouchable
			onPress={() => openLocationInMaps(coordinates, label)}
			accessibilityRole='link'
			accessibilityLabel={label}
			style={[styles.card, { borderColor: colors.strokeLight }]}>
			{showImage ? (
				<Image
					source={{ uri: imageUri, headers: { Referer: referer } }}
					style={styles.image}
					contentFit='cover'
					onError={() => setFailedImageUri(imageUri)}
				/>
			) : (
				<View style={styles.link}>
					<CustomIcon name='pin-map' size={20} color={colors.fontInfo} />
					<Text style={[styles.linkText, { color: colors.fontInfo }]}>{I18n.t('View_location')}</Text>
				</View>
			)}
		</MessageActionTouchable>
	);
};
