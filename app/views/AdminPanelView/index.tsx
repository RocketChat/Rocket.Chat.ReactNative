import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';

import I18n from '~/i18n';
import { headerLeftDrawer } from '~/lib/methods/helpers/navigation/headerActions';
import { getUserSelector } from '~/selectors/login';
import SafeAreaView from '~/containers/SafeAreaView';
import { type AdminPanelStackParamList } from '~/stacks/types';
import { type IApplicationState } from '~/definitions/redux';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import { buildLoginScript, buildSessionSeedScript } from './buildLoginScript';

const AdminPanelView = () => {
	const navigation = useNavigation<NativeStackNavigationProp<AdminPanelStackParamList, 'AdminPanelView'>>();
	const baseUrl = useSelector((state: IApplicationState) => state.server.server);
	const token = useSelector((state: IApplicationState) => getUserSelector(state).token);
	const serverVersion = useSelector((state: IApplicationState) => state.server.version);
	const userId = useSelector((state: IApplicationState) => getUserSelector(state).id);
	const isMasterDetail = useMasterDetail();
	const insets = useSafeAreaInsets();

	useEffect(() => {
		navigation.setOptions({
			...(isMasterDetail ? { headerLeft: undefined } : headerLeftDrawer(navigation)),
			title: I18n.t('Admin_Panel')
		});
	}, [isMasterDetail, navigation]);

	if (!baseUrl) {
		return null;
	}

	const usesStoredSession = compareServerVersion(serverVersion, 'greaterThanOrEqualTo', '9.0.0');
	const sessionSeed = usesStoredSession ? buildSessionSeedScript({ baseUrl, userId, token }) : 'true;';
	const str = usesStoredSession ? 'true;' : buildLoginScript(token);

	return (
		<SafeAreaView testID='admin-panel-view'>
			<WebView
				// https://github.com/react-native-community/react-native-webview/issues/1311
				onMessage={() => {}}
				source={{ uri: `${baseUrl}/admin/info?layout=embedded` }}
				injectedJavaScriptBeforeContentLoaded={sessionSeed}
				injectedJavaScript={str}
				containerStyle={{ paddingBottom: insets.bottom }}
			/>
		</SafeAreaView>
	);
};

export default AdminPanelView;
