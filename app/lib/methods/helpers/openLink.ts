import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import parse from 'url-parse';

import { themes } from '~/lib/constants/colors';
import { type TSupportedThemes } from '~/theme';
import UserPreferences from '../userPreferences';
import ensureSecureProtocol from './ensureSecureProtocol';
import log from './log';

export const DEFAULT_BROWSER_KEY = 'DEFAULT_BROWSER_KEY';

const scheme = {
	chrome: 'googlechrome:',
	chromeSecure: 'googlechromes:',
	edge: 'microsoft-edge-http:',
	edgeSecure: 'microsoft-edge-https:',
	firefox: 'firefox:',
	brave: 'brave:'
};

const appSchemeURL = (url: string, browser: string): string => {
	let schemeUrl = url;
	const parsedUrl = parse(url, true);
	const { protocol } = parsedUrl;
	const isSecure = ['https:'].includes(protocol);

	if (browser === 'Chrome') {
		if (!isSecure) {
			schemeUrl = url.replace(protocol, scheme.chrome);
		} else {
			schemeUrl = url.replace(protocol, scheme.chromeSecure);
		}
	} else if (browser === 'Microsoft Edge' && ['http:', 'https:'].includes(protocol)) {
		schemeUrl = url.replace(protocol, isSecure ? scheme.edgeSecure : scheme.edge);
	} else if (browser === 'Firefox') {
		schemeUrl = `${scheme.firefox}//open-url?url=${url}`;
	} else if (browser === 'Brave') {
		schemeUrl = `${scheme.brave}//open-url?url=${url}`;
	}

	return schemeUrl;
};

const openLink = async (url: string, theme: TSupportedThemes = 'light'): Promise<void> => {
	const phoneOrEmailRegExp = new RegExp(/^(tel:|mailto:)/);
	if (phoneOrEmailRegExp.test(url)) {
		try {
			await Linking.openURL(url);
			return;
		} catch (e) {
			log(e);
		}
	}

	url = ensureSecureProtocol(url);
	try {
		const browser = UserPreferences.getString(DEFAULT_BROWSER_KEY);
		if (browser === 'In_app') {
			await WebBrowser.openBrowserAsync(url, {
				toolbarColor: themes[theme].surfaceHeader,
				controlsColor: themes[theme].fontSecondaryInfo,
				// https://github.com/expo/expo/pull/4923
				enableBarCollapsing: true,
				showTitle: true
			});
		} else {
			const schemeUrl = appSchemeURL(url, browser!.replace(':', ''));
			await Linking.openURL(schemeUrl);
		}
	} catch {
		try {
			await Linking.openURL(url);
		} catch {
			// do nothing
		}
	}
};

export default openLink;
