import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { useSelector } from 'react-redux';
import { useScrollBottomInset } from '~/lib/hooks/useScrollBottomInset';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';

import I18n from '~/i18n';
import { headerLeftDrawer } from '~/lib/methods/helpers/navigation/headerActions';
import { getUserSelector } from '~/selectors/login';
import SafeAreaView from '~/containers/SafeAreaView';
import { type AdminPanelStackParamList } from '~/stacks/types';
import { type IApplicationState } from '~/definitions/redux';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { buildLoginScript, buildStoreCredentialsScript, getServerOrigin } from './buildLoginScript';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';

const AdminPanelView = () => {
	const navigation = useNavigation<NativeStackNavigationProp<AdminPanelStackParamList, 'AdminPanelView'>>();
	const baseUrl = useSelector((state: IApplicationState) => state.server.server);
	const userId = useSelector((state: IApplicationState) => getUserSelector(state).id);
	const token = useSelector((state: IApplicationState) => getUserSelector(state).token);
	const isMasterDetail = useMasterDetail();
	const bottom = useScrollBottomInset();

	useEffect(() => {
		navigation.setOptions({
			...(isMasterDetail ? { headerLeft: undefined } : headerLeftDrawer(navigation)),
			title: I18n.t('Admin_Panel')
		});
	}, [isMasterDetail, navigation]);

	if (!baseUrl) {
		return null;
	}

	const origin = getServerOrigin(baseUrl);
	const credentials = origin && userId && token ? { origin, userId, token } : undefined;

	return (
		<SafeAreaView testID='admin-panel-view'>
			<WebView
				contentInsetAdjustmentBehavior={nativeHeaderContentInset}
				// https://github.com/react-native-community/react-native-webview/issues/1311
				onMessage={() => {}}
				source={{ uri: `${baseUrl}/admin/info?layout=embedded` }}
				injectedJavaScriptBeforeContentLoaded={credentials && buildStoreCredentialsScript(credentials)}
				injectedJavaScript={credentials && buildLoginScript(credentials)}
				containerStyle={{ paddingBottom: bottom }}
			/>
		</SafeAreaView>
	);
};

export default AdminPanelView;
