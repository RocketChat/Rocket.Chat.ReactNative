import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Location from 'expo-location';

import Button from '~/containers/Button';
import { CustomIcon } from '~/containers/CustomIcon';
import I18n from '~/i18n';
import { type IUser } from '~/definitions/IUser';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useStaticMapApiKey } from '~/lib/hooks/useStaticMapApiKey';
import log from '~/lib/methods/helpers/log';
import { buildStaticMapUrl, MAP_ASPECT_RATIO, type TLocationCoordinates } from '~/lib/methods/helpers/location';
import { sendMessage } from '~/lib/methods/sendMessage';
import { useTheme } from '~/theme';
import sharedStyles from '~/views/Styles';

const POSITION_TIMEOUT_MS = 15_000;
const COORDINATE_DECIMALS = 5;
const PREVIEW_WIDTH = 320;

const styles = StyleSheet.create({
	container: {
		padding: 16,
		gap: 12
	},
	title: {
		fontSize: 18,
		...sharedStyles.textBold
	},
	preview: {
		width: '100%',
		aspectRatio: MAP_ASPECT_RATIO,
		borderRadius: 4
	},
	fallback: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		padding: 12
	},
	fallbackText: {
		fontSize: 16,
		...sharedStyles.textMedium
	},
	message: {
		fontSize: 16,
		...sharedStyles.textRegular
	},
	loading: {
		alignItems: 'center',
		padding: 24
	}
});

const formatCoordinate = (value: number) => String(Number(value.toFixed(COORDINATE_DECIMALS)));

const formatCoordinates = ({ latitude, longitude }: TLocationCoordinates) =>
	`${formatCoordinate(latitude)}, ${formatCoordinate(longitude)}`;

const usePreviewPosition = () => {
	const [position, setPosition] = useState<TLocationCoordinates | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let mounted = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const timeout = new Promise<never>((_resolve, reject) => {
			timer = setTimeout(() => reject(new Error('Location request timed out')), POSITION_TIMEOUT_MS);
		});
		Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), timeout])
			.then(({ coords }) => {
				if (mounted) setPosition({ latitude: coords.latitude, longitude: coords.longitude });
			})
			.catch(error => {
				if (mounted) setFailed(true);
				log(error);
			})
			.finally(() => clearTimeout(timer));
		return () => {
			mounted = false;
			clearTimeout(timer);
		};
	}, []);

	return { position, failed };
};

type TShareLocationSheetProps = {
	rid: string;
	tmid?: string;
	user: Partial<Pick<IUser, 'id' | 'username' | 'name'>>;
	onClose: () => void;
	canShare?: () => Promise<boolean>;
};

export const ShareLocationSheet = ({ rid, tmid, user, onClose, canShare }: TShareLocationSheetProps) => {
	const { colors } = useTheme();
	const baseUrl = useAppSelector(state => state.server.server);
	const apiKey = useStaticMapApiKey();
	const { position, failed } = usePreviewPosition();
	const [imageFailed, setImageFailed] = useState(false);
	const [sharing, setSharing] = useState(false);
	const sharingRef = useRef(false);
	const openRef = useRef(true);

	useEffect(() => {
		openRef.current = true;
		return () => {
			openRef.current = false;
		};
	}, []);

	const close = () => {
		if (!openRef.current) {
			return;
		}
		openRef.current = false;
		onClose();
	};

	const handleShare = async () => {
		if (sharingRef.current || !position) {
			return;
		}
		sharingRef.current = true;
		setSharing(true);
		try {
			if (canShare && !(await canShare())) {
				close();
				return;
			}
		} catch (error) {
			log(error);
			close();
			return;
		}
		if (!openRef.current) {
			return;
		}
		sendMessage(rid, '', tmid, user, {
			location: { type: 'Point', coordinates: [position.longitude, position.latitude] }
		}).catch(log);
		close();
	};

	if (failed) {
		return (
			<View style={styles.container}>
				<Text style={[styles.message, { color: colors.fontDefault }]}>{I18n.t('Could_not_get_location')}</Text>
				<Button title={I18n.t('Cancel')} type='secondary' onPress={close} />
			</View>
		);
	}

	if (!position) {
		return (
			<View style={styles.loading}>
				<Text style={[styles.title, { color: colors.fontDefault }]}>{I18n.t('Share_location')}</Text>
				<ActivityIndicator color={colors.fontDefault} />
			</View>
		);
	}

	const showImage = !imageFailed && apiKey !== '';
	const imageUri = buildStaticMapUrl({ ...position, apiKey, width: PREVIEW_WIDTH });
	const referer = `${baseUrl.replace(/\/+$/, '')}/`;

	return (
		<View style={styles.container}>
			<Text style={[styles.title, { color: colors.fontDefault }]}>{I18n.t('Share_location')}</Text>
			{showImage ? (
				<Image
					source={{ uri: imageUri, headers: { Referer: referer } }}
					style={styles.preview}
					contentFit='cover'
					onError={() => setImageFailed(true)}
				/>
			) : (
				<View style={styles.fallback}>
					<CustomIcon name='pin-map' size={20} color={colors.fontInfo} />
					<Text style={[styles.fallbackText, { color: colors.fontInfo }]}>{formatCoordinates(position)}</Text>
				</View>
			)}
			<Button title={I18n.t('Share')} onPress={handleShare} disabled={sharing} />
			<Button title={I18n.t('Cancel')} type='secondary' onPress={close} />
		</View>
	);
};
