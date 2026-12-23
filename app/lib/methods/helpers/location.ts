import { Linking, Platform } from 'react-native';

import { type IMessageLocation } from '~/definitions/IMessage';
import log from '~/lib/methods/helpers/log';

export type TLocationCoordinates = { latitude: number; longitude: number };

type TStaticMapOptions = TLocationCoordinates & { apiKey: string; width: number };

const MAX_MAP_SIZE = 640;

export const MAP_ASPECT_RATIO = 5 / 3;

const isInRange = (value: number, limit: number) => value >= -limit && value <= limit;

export const getLocationCoordinates = (location?: IMessageLocation | null): TLocationCoordinates | null => {
	const coordinates: unknown = location?.coordinates;
	if (!Array.isArray(coordinates) || coordinates.length !== 2) {
		return null;
	}
	const [longitude, latitude] = coordinates as number[];
	if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
		return null;
	}
	if (!isInRange(latitude, 90) || !isInRange(longitude, 180)) {
		return null;
	}
	return { latitude, longitude };
};

export const sanitizeLocation = (location: unknown): IMessageLocation | undefined =>
	(location as IMessageLocation | undefined)?.type === 'Point' && getLocationCoordinates(location as IMessageLocation)
		? (location as IMessageLocation)
		: undefined;

const clampMapSize = (value: number) => Math.min(MAX_MAP_SIZE, Math.round(value));

export const buildStaticMapUrl = ({ latitude, longitude, apiKey, width }: TStaticMapOptions): string => {
	const point = `${latitude},${longitude}`;
	const mapWidth = clampMapSize(width);
	const size = `${mapWidth}x${clampMapSize(mapWidth / MAP_ASPECT_RATIO)}`;
	return `https://maps.googleapis.com/maps/api/staticmap?center=${point}&zoom=15&size=${size}&scale=2&markers=color:red%7C${point}&key=${encodeURIComponent(apiKey.trim())}`;
};

export const getMapsUrl = (platform: 'ios' | 'android', { latitude, longitude }: TLocationCoordinates, label: string): string => {
	const point = `${latitude},${longitude}`;
	if (platform === 'ios') {
		return `https://maps.apple.com/?ll=${point}&q=${encodeURIComponent(label)}`;
	}
	return `geo:${point}?q=${point}(${encodeURIComponent(label)})`;
};

export const getMapsWebUrl = ({ latitude, longitude }: TLocationCoordinates): string =>
	`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

const openWebFallback = async (coordinates: TLocationCoordinates) => {
	try {
		await Linking.openURL(getMapsWebUrl(coordinates));
	} catch (error) {
		log(error);
	}
};

export const openLocationInMaps = async (coordinates: TLocationCoordinates, label: string): Promise<void> => {
	try {
		await Linking.openURL(getMapsUrl(Platform.OS === 'ios' ? 'ios' : 'android', coordinates, label));
	} catch {
		await openWebFallback(coordinates);
	}
};
