import { useContext, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import MessageActionTouchable from './Touchable/MessageActionTouchable';
import { WidthAwareContext, WidthAwareView } from './WidthAwareView';
import { useLocation, useMessageIgnored, useMessageStatus } from '../stores/MessageStore';
import { useBaseUrl } from '../stores/MessageRoomStore';
import { useStaticMapApiKey } from '~/lib/hooks/useStaticMapApiKey';
import { useTheme } from '~/theme';
import { CustomIcon } from '~/containers/CustomIcon';
import I18n from '~/i18n';
import {
	buildStaticMapUrl,
	getLocationCoordinates,
	MAP_ASPECT_RATIO,
	openLocationInMaps,
	type TLocationCoordinates
} from '~/lib/methods/helpers/location';
import sharedStyles from '~/views/Styles';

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

const LocationCard = ({ coordinates }: { coordinates: TLocationCoordinates }) => {
	const apiKey = useStaticMapApiKey();
	const baseUrl = useBaseUrl();
	const width = useContext(WidthAwareContext);
	const { isTemp: undelivered } = useMessageStatus();
	const { colors } = useTheme();
	const [failedImageUri, setFailedImageUri] = useState<string | null>(null);

	const label = I18n.t('Shared_location');
	const canRequestMap = !!apiKey && !undelivered;
	const imageUri = canRequestMap && width ? buildStaticMapUrl({ ...coordinates, apiKey, width }) : '';
	const showLink = !canRequestMap || (!!imageUri && imageUri === failedImageUri);
	const referer = `${baseUrl.replace(/\/+$/, '')}/`;

	const renderMap = () => {
		if (showLink) {
			return (
				<View style={styles.link}>
					<CustomIcon name='pin-map' size={20} color={colors.fontInfo} />
					<Text style={[styles.linkText, { color: colors.fontInfo }]}>{I18n.t('View_location')}</Text>
				</View>
			);
		}
		if (!imageUri) {
			return <View style={styles.image} />;
		}
		return (
			<Image
				source={{ uri: imageUri, headers: { Referer: referer } }}
				style={styles.image}
				contentFit='cover'
				onError={() => setFailedImageUri(imageUri)}
			/>
		);
	};

	return (
		<MessageActionTouchable
			onPress={() => openLocationInMaps(coordinates, label)}
			accessibilityRole='link'
			accessibilityLabel={label}
			style={[styles.card, { borderColor: colors.strokeLight }]}>
			{renderMap()}
		</MessageActionTouchable>
	);
};

export const Location = () => {
	const coordinates = getLocationCoordinates(useLocation());
	const isIgnored = useMessageIgnored();

	if (!coordinates || isIgnored) {
		return null;
	}

	return (
		<WidthAwareView>
			<LocationCard coordinates={coordinates} />
		</WidthAwareView>
	);
};
