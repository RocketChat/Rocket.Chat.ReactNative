import { createElement, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import * as Location from 'expo-location';

import I18n from '~/i18n';
import { useActionSheet } from '~/containers/ActionSheet/Provider';
import { useComposerRid, useComposerTmid } from '~/containers/MessageComposer/ComposerStore';
import { ShareLocationSheet } from '~/containers/MessageComposer/components/ShareLocationSheet';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useSetting } from '~/lib/hooks/useSetting';
import { useStaticMapApiKey } from '~/lib/hooks/useStaticMapApiKey';
import { openAppSettings } from '~/lib/methods/helpers/openAppSettings';
import log from '~/lib/methods/helpers/log';
import { getUserSelector } from '~/selectors/login';

const useRoomSubscription = (rid: string | undefined): TSubscriptionModel | null => {
	const [loaded, setLoaded] = useState<{ rid?: string; subscription: TSubscriptionModel | null }>({ subscription: null });

	useEffect(() => {
		if (!rid) {
			return;
		}
		let cancelled = false;
		const loadSubscription = async () => {
			const subscription = await getSubscriptionByRoomId(rid);
			if (!cancelled) {
				setLoaded({ rid, subscription });
			}
		};
		loadSubscription();
		return () => {
			cancelled = true;
		};
	}, [rid]);

	return loaded.rid === rid ? loaded.subscription : null;
};

const resolveForegroundPermission = async () => {
	const current = await Location.getForegroundPermissionsAsync();
	if (current.granted || !current.canAskAgain) {
		return current;
	}
	return Location.requestForegroundPermissionsAsync();
};

const isShareableRoom = (subscription: TSubscriptionModel | null) =>
	!!subscription && !subscription.encrypted && !subscription.federated;

const canShareInRoom = async (rid: string) => isShareableRoom(await getSubscriptionByRoomId(rid));

const alertPermissionDenied = () => {
	Alert.alert(I18n.t('Location_access_needed'), I18n.t('Go_to_your_device_settings_and_allow_location'), [
		{ text: I18n.t('Cancel'), style: 'cancel' },
		{ text: I18n.t('Settings'), onPress: openAppSettings }
	]);
};

export const useShareLocation = () => {
	const rid = useComposerRid();
	const tmid = useComposerTmid();
	const user = useAppSelector(getUserSelector);
	const { showActionSheet, hideActionSheet } = useActionSheet();
	const mapViewEnabled = useSetting('MapView_Enabled') === true;
	const apiKey = useStaticMapApiKey();
	const subscription = useRoomSubscription(rid);

	const mapReady = mapViewEnabled && !!apiKey;
	const canShareLocation = mapReady && isShareableRoom(subscription);
	const live = useRef<{ rid?: string; mapReady: boolean }>({ mapReady: false });
	const pendingRid = useRef<string | undefined>(undefined);

	useEffect(() => {
		live.current = { rid, mapReady };
		return () => {
			live.current = { mapReady: false };
		};
	}, [rid, mapReady]);

	const shareLocation = async () => {
		if (!rid || pendingRid.current === rid) {
			return;
		}
		const isCurrent = () => live.current.rid === rid && live.current.mapReady;
		pendingRid.current = rid;
		try {
			if (!isCurrent() || !(await canShareInRoom(rid))) {
				return;
			}
			const servicesEnabled = await Location.hasServicesEnabledAsync();
			if (!isCurrent()) {
				return;
			}
			if (!servicesEnabled) {
				Alert.alert(I18n.t('Location_access_needed'), I18n.t('Location_services_disabled'));
				return;
			}
			const permission = await resolveForegroundPermission();
			if (!isCurrent()) {
				return;
			}
			if (permission.granted) {
				showActionSheet({
					children: createElement(ShareLocationSheet, {
						rid,
						tmid,
						user,
						onClose: hideActionSheet,
						canShare: () => canShareInRoom(rid)
					}),
					hasCancel: false
				});
				return;
			}
			if (!permission.canAskAgain) {
				alertPermissionDenied();
			}
		} catch (error) {
			log(error);
			if (isCurrent()) {
				Alert.alert(I18n.t('Could_not_get_location'));
			}
		} finally {
			if (pendingRid.current === rid) {
				pendingRid.current = undefined;
			}
		}
	};

	return { canShareLocation, shareLocation };
};
