import { Fragment, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';

import I18n from '~/i18n';
import * as List from '~/containers/List';
import { DEFAULT_BROWSER_KEY } from '~/lib/methods/helpers/openLink';
import { isIOS } from '~/lib/methods/helpers/deviceInfo';
import SafeAreaView from '~/containers/SafeAreaView';
import UserPreferences from '~/lib/methods/userPreferences';
import { events, logEvent } from '~/lib/methods/helpers/log';

export type TValue = 'inApp' | 'systemDefault:' | 'googlechrome:' | 'microsoft-edge-https:' | 'firefox:' | 'brave:';

export interface IBrowsersValues {
	title: string;
	value: TValue;
}

const DEFAULT_BROWSERS: IBrowsersValues[] = [
	{
		title: 'In_app',
		value: 'inApp'
	},
	{
		title: 'System_default',
		value: 'systemDefault:'
	}
];

const BROWSERS: IBrowsersValues[] = [
	{
		title: 'Chrome',
		value: 'googlechrome:'
	},
	{
		title: 'Microsoft Edge',
		value: 'microsoft-edge-https:'
	},
	{
		title: 'Firefox',
		value: 'firefox:'
	},
	{
		title: 'Brave',
		value: 'brave:'
	}
];

const DefaultBrowserView = () => {
	const [browser, setBrowser] = useState(() => UserPreferences.getString(DEFAULT_BROWSER_KEY));
	const [supported, setSupported] = useState<IBrowsersValues[]>([]);

	const navigation = useNavigation();

	useLayoutEffect(() => {
		navigation.setOptions({
			title: I18n.t('Default_browser')
		});
	}, [navigation]);

	useEffect(() => {
		if (isIOS) {
			BROWSERS.forEach(browser => {
				const { value } = browser;
				Linking.canOpenURL(value).then(installed => {
					if (installed) {
						setSupported(supported => [...supported, browser]);
					}
				});
			});
		}
	}, []);

	const changeDefaultBrowser = useCallback((newBrowser: TValue) => {
		logEvent(events.DB_CHANGE_DEFAULT_BROWSER, { browser: newBrowser });
		const browser = newBrowser || 'systemDefault:';
		try {
			UserPreferences.setString(DEFAULT_BROWSER_KEY, browser);
			setBrowser(browser);
		} catch {
			logEvent(events.DB_CHANGE_DEFAULT_BROWSER_F);
		}
	}, []);
	const browsers = DEFAULT_BROWSERS.concat(supported);
	const renderBrowser = (item: IBrowsersValues) => (
		<List.Radio
			isSelected={(!browser && item.value === 'systemDefault:') || item.title === browser}
			title={item.title}
			value={item.value}
			translateTitle={['In_app', 'System_default'].includes(item.title)}
			translateSubtitle={false}
			onPress={changeDefaultBrowser}
			testID={`default-browser-view-${item.value}`}
		/>
	);

	return (
		<SafeAreaView testID='default-browser-view'>
			<List.Container>
				<List.Section title='Choose_where_you_want_links_be_opened'>
					<List.Separator />
					{browsers.map(item => (
						<Fragment key={item.value}>
							{renderBrowser(item)}
							<List.Separator />
						</Fragment>
					))}
				</List.Section>
			</List.Container>
		</SafeAreaView>
	);
};

export default DefaultBrowserView;
