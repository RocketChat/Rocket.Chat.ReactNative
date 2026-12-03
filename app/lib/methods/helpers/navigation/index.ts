import { createElement, type ReactElement, type RefObject } from 'react';
import { DarkTheme, DefaultTheme } from '@react-navigation/native';
import { type NativeStackHeaderProps, type NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { type SearchBarCommands, type SearchBarProps } from 'react-native-screens';

import { themes } from '~/lib/constants/colors';
import { type TSupportedThemes } from '~/theme';
import sharedStyles from '~/views/Styles';
import Header from '~/containers/Header';
import I18n from '~/i18n';
import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';
import { screenBackgroundColor } from '~/lib/methods/helpers/screenBackgroundColor';
import { headerRightActions } from './headerActions';

export const defaultHeader: NativeStackNavigationOptions = hasNativeHeaderBar
	? {
			headerTransparent: true,
			headerBackButtonDisplayMode: 'minimal'
		}
	: {
			header: (props: NativeStackHeaderProps): ReactElement => createElement(Header, props)
		};

export const outsideHeaderRightLegal = (
	navigation: { navigate: (screen: 'LegalView') => void },
	testID: string
): NativeStackNavigationOptions =>
	headerRightActions([{ label: I18n.t('More'), icon: 'kebab', testID, onPress: () => navigation.navigate('LegalView') }]);

interface IStackedSearchBarOptions {
	ref?: RefObject<SearchBarCommands | null>;
	onFocus?: () => void;
	onChangeText: (text: string) => void;
	onCancel?: () => void;
	onSearch?: () => void;
	placeholder?: string;
}

export const stackedSearchBarOptions = ({
	ref,
	onFocus,
	onChangeText,
	onCancel,
	onSearch,
	placeholder = I18n.t('Search')
}: IStackedSearchBarOptions): SearchBarProps => ({
	ref,
	placement: 'stacked',
	hideWhenScrolling: false,
	placeholder,
	onFocus,
	onChangeText: event => onChangeText(event.nativeEvent.text),
	onSearchButtonPress: onSearch,
	onCancelButtonPress: onCancel ?? (() => onChangeText(''))
});

const translucentHeaderAlpha = 'F2';

export const translucentHeaderStyle = (pageColor: string): NativeStackNavigationOptions['headerStyle'] => ({
	backgroundColor: `${pageColor}${translucentHeaderAlpha}`
});

export const themedHeader = (theme: TSupportedThemes): NativeStackNavigationOptions => ({
	headerTintColor: themes[theme].fontDefault,
	...(hasNativeHeaderBar
		? {
				headerTransparent: true,
				headerShadowVisible: false,
				headerStyle: translucentHeaderStyle(themes[theme].surfaceTint),
				headerBlurEffect: 'systemUltraThinMaterial',
				headerTitleStyle: { color: themes[theme].fontTitlesLabels },
				headerSubtitleColor: themes[theme].fontSecondaryInfo
			}
		: {
				headerStyle: {
					backgroundColor: themes[theme].surfaceHeader
				},
				headerTitleStyle: { ...sharedStyles.textBold, color: themes[theme].fontTitlesLabels, fontSize: 16 }
			})
});

export const nativeHeaderContentInset = hasNativeHeaderBar ? 'automatic' : undefined;

export const navigationTheme = (theme: TSupportedThemes) => {
	const defaultNavTheme = theme === 'light' ? DefaultTheme : DarkTheme;

	return {
		...defaultNavTheme,
		colors: {
			...defaultNavTheme.colors,
			background: screenBackgroundColor(themes[theme], 'surfaceRoom'),
			border: themes[theme].strokeLight
		}
	};
};

// Gets the current screen from navigation state
export const getActiveRoute: any = (state: any) => {
	const route = state?.routes[state?.index];

	if (route?.state) {
		// Dive into nested navigators
		return getActiveRoute(route.state);
	}

	return route;
};

export const getActiveRouteName = (state: any) => getActiveRoute(state)?.name;
