import { createElement, useEffect, useState } from 'react';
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
	const apiKey = useSetting('MapView_GMapsAPIKey') as string | undefined;
	const subscription = useRoomSubscription(rid);

	const canShareLocation = mapViewEnabled && !!apiKey?.trim() && isShareableRoom(subscription);

	const shareLocation = async () => {
		if (!rid) {
			return;
		}
		try {
			if (!(await canShareInRoom(rid))) {
				return;
			}
			if (!(await Location.hasServicesEnabledAsync())) {
				Alert.alert(I18n.t('Location_access_needed'), I18n.t('Location_services_disabled'));
				return;
			}
			const permission = await resolveForegroundPermission();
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
			Alert.alert(I18n.t('Could_not_get_location'));
		}
	};

	return { canShareLocation, shareLocation };
};
