import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { FlatList, StyleSheet, Switch } from 'react-native';
import { type Subscription } from 'rxjs';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { useScrollBottomInset } from '~/lib/hooks/useScrollBottomInset';

import * as List from '~/containers/List';
import SafeAreaView from '~/containers/SafeAreaView';
import { type ISubscription } from '~/definitions/ISubscription';
import I18n from '~/i18n';
import { events, logEvent } from '~/lib/methods/helpers/log';
import { getSupportedLanguagesAutoTranslate, saveAutoTranslate } from '~/lib/services/restApi';
import { type ChatsStackParamList } from '~/stacks/types';
import { useTheme } from '~/theme';
import { nativeHeaderContentInset } from '~/lib/methods/helpers/navigation';

const styles = StyleSheet.create({
	list: {
		paddingTop: 16
	}
});

const AutoTranslateView = (): ReactElement => {
	const navigation = useNavigation();
	const {
		params: { rid, room }
	} = useRoute<RouteProp<ChatsStackParamList, 'AutoTranslateView'>>();
	const { colors } = useTheme();
	const bottom = useScrollBottomInset();

	const [languages, setLanguages] = useState<{ language: string; name: string }[]>([]);
	const [selectedLanguage, setSelectedLanguage] = useState<string | undefined>(room?.autoTranslateLanguage);
	const [enableAutoTranslate, setEnableAutoTranslate] = useState<boolean | undefined>(room?.autoTranslate);
	const subscription = useRef<Subscription | null>(null);

	useLayoutEffect(() => {
		navigation.setOptions({
			title: I18n.t('Auto_Translate')
		});
	}, [navigation]);

	useEffect(() => {
		(async () => {
			try {
				const languages = await getSupportedLanguagesAutoTranslate();
				setLanguages(languages);
			} catch (error) {
				console.log(error);
			}
		})();
	}, []);

	useEffect(() => {
		let letSelectedLanguage = selectedLanguage;
		let letAutoTranslate = enableAutoTranslate;
		subscription.current = room.observe().subscribe((changes: ISubscription) => {
			if (letSelectedLanguage !== changes.autoTranslateLanguage) {
				setSelectedLanguage(changes.autoTranslateLanguage);
				letSelectedLanguage = changes.autoTranslateLanguage;
			}
			if (letAutoTranslate !== changes.autoTranslate) {
				setEnableAutoTranslate(changes.autoTranslate);
				letAutoTranslate = changes.autoTranslate;
			}
		});
		return () => subscription.current?.unsubscribe && subscription.current.unsubscribe();
	}, []);

	const toggleAutoTranslate = async () => {
		logEvent(events.AT_TOGGLE_TRANSLATE);
		try {
			setEnableAutoTranslate(!enableAutoTranslate);
			await saveAutoTranslate({
				rid,
				field: 'autoTranslate',
				value: !enableAutoTranslate,
				options: { defaultLanguage: 'en' }
			});
		} catch (error) {
			setEnableAutoTranslate(!enableAutoTranslate);
			logEvent(events.AT_TOGGLE_TRANSLATE_F);
		}
	};

	const saveAutoTranslateLanguage = async (selectedLanguage: string) => {
		logEvent(events.AT_SET_LANG);
		try {
			await saveAutoTranslate({
				rid,
				field: 'autoTranslateLanguage',
				value: selectedLanguage
			});
			setSelectedLanguage(selectedLanguage);
		} catch (error) {
			logEvent(events.AT_SET_LANG_F);
		}
	};

	return (
		<SafeAreaView>
			<FlatList
				contentInsetAdjustmentBehavior={nativeHeaderContentInset}
				testID='auto-translate-view'
				data={languages}
				keyExtractor={item => item.name || item.language}
				renderItem={({ item: { language, name } }) => (
					<List.Item
						title={name || language}
						onPress={() => saveAutoTranslateLanguage(language)}
						testID={`auto-translate-view-${language}`}
						right={() =>
							selectedLanguage === language ? (
								<List.Icon testID={`auto-translate-view-${language}-check`} name='check' color={colors.badgeBackgroundLevel2} />
							) : null
						}
						translateTitle={false}
						additionalAccessibilityLabel={selectedLanguage === language}
						additionalAccessibilityLabelCheck
					/>
				)}
				ListHeaderComponent={
					<>
						<List.Separator />
						<List.Item
							title='Enable_Auto_Translate'
							right={() => (
								<Switch testID='auto-translate-view-switch' value={enableAutoTranslate} onValueChange={toggleAutoTranslate} />
							)}
							additionalAccessibilityLabel={enableAutoTranslate}
						/>
						<List.Separator />
					</>
				}
				ItemSeparatorComponent={List.Separator}
				ListFooterComponent={List.Separator}
				contentContainerStyle={[List.styles.contentContainerStyleFlatList, styles.list, { paddingBottom: bottom }]}
			/>
		</SafeAreaView>
	);
};

export default AutoTranslateView;
