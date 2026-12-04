import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { useKeepAwake } from 'expo-keep-awake';
import { useCallback, useLayoutEffect, type ReactElement } from 'react';
import { StyleSheet } from 'react-native';
import WebView from 'react-native-webview';
import { type ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { URL } from 'react-native-url-polyfill';

import SafeAreaView from '~/containers/SafeAreaView';
import I18n from '~/i18n';
import { userAgent } from '~/lib/constants/userAgent';
import { headerLeftCloseModal } from '~/lib/methods/helpers/navigation/headerActions';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import openLink from '~/lib/methods/helpers/openLink';
import { type InsideStackParamList } from '~/stacks/types';
import { useTheme } from '~/theme';

const isSameOrigin = (target: string, base: string): boolean => {
	try {
		return new URL(target).origin === new URL(base).origin;
	} catch {
		return false;
	}
};

const VideoConfWebView = (): ReactElement => {
	const {
		params: { url }
	} = useRoute<RouteProp<InsideStackParamList, 'VideoConfWebView'>>();
	const navigation = useNavigation();
	const { bottom } = useSafeAreaInsets();
	const { theme } = useTheme();

	useLayoutEffect(() => {
		navigation.setOptions({
			title: I18n.t('Video_call'),
			...headerLeftCloseModal(navigation, 'video-conf-webview-close')
		});
	}, [navigation]);

	useKeepAwake();

	const onShouldStartLoadWithRequest = useCallback(
		({ url: target, isTopFrame }: ShouldStartLoadRequest) => {
			if (isTopFrame === false || isSameOrigin(target, url)) {
				return true;
			}
			openLink(target, theme);
			return false;
		},
		[url, theme]
	);

	return (
		<SafeAreaView testID='video-conf-webview'>
			<WebView
				source={{ uri: url }}
				startInLoadingState
				style={[styles.webview, { marginBottom: bottom }]}
				userAgent={userAgent}
				domStorageEnabled
				allowsInlineMediaPlayback
				onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
				mediaCapturePermissionGrantType='grantIfSameHostElseDeny'
				mediaPlaybackRequiresUserAction={isIOS}
			/>
		</SafeAreaView>
	);
};

const styles = StyleSheet.create({
	webview: { flex: 1 }
});

export default VideoConfWebView;
