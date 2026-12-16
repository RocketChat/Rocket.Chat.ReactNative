import { type ReactElement, useLayoutEffect, useState } from 'react';
import { FlatList, StyleSheet, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as List from '~/containers/List';
import { PlainSeparator } from '~/containers/NativeListRow/components/Separator';
import { useListBackgroundColor } from '~/containers/NativeListRow/hooks/useListBackgroundColor';
import SafeAreaView from '~/containers/SafeAreaView';
import SearchBox from '~/containers/SearchBox';
import I18n from '~/i18n';
import { type SettingsStackParamList } from '~/stacks/types';
import { useTheme } from '~/theme';
import sharedStyles from '../Styles';
import LibraryItem from './LibraryItem';
import { useOpenSourceLibraries } from './useOpenSourceLibraries';

const styles = StyleSheet.create({
	noResult: {
		fontSize: 16,
		paddingVertical: 56,
		...sharedStyles.textSemibold,
		...sharedStyles.textAlignCenter
	}
});

const OpenSourceLibrariesView = (): ReactElement => {
	const navigation = useNavigation<NativeStackNavigationProp<SettingsStackParamList, 'OpenSourceLibrariesView'>>();
	const { colors } = useTheme();
	const listBackgroundColor = useListBackgroundColor(colors.surfaceHover);
	const { bottom } = useSafeAreaInsets();
	const [searchText, setSearchText] = useState('');
	const libraries = useOpenSourceLibraries(searchText);

	useLayoutEffect(() => {
		navigation.setOptions({ title: I18n.t('Open_source_libraries') });
	}, [navigation]);

	return (
		<SafeAreaView testID='open-source-libraries-view' style={{ backgroundColor: listBackgroundColor }}>
			<FlatList
				data={libraries}
				keyExtractor={library => library.name}
				renderItem={({ item }) => <LibraryItem library={item} />}
				ItemSeparatorComponent={PlainSeparator}
				ListHeaderComponent={
					<>
						<SearchBox onChangeText={setSearchText} testID='open-source-libraries-view-search' />
						<List.Separator />
					</>
				}
				ListFooterComponent={List.Separator}
				ListEmptyComponent={
					<Text style={[styles.noResult, { color: colors.fontTitlesLabels }]}>{I18n.t('No_results_found')}</Text>
				}
				keyboardShouldPersistTaps='handled'
				contentContainerStyle={{ paddingBottom: bottom }}
			/>
		</SafeAreaView>
	);
};

export default OpenSourceLibrariesView;
