import { useLayoutEffect } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { EnrichedMarkdownText } from 'react-native-enriched-markdown';

import { buildMarkdownStyle } from '../containers/markdown/buildMarkdownStyle';
import { useMarkdownLinkPress } from '../containers/markdown/hooks/useMarkdownLinkPress';
import I18n from '../i18n';
import { useAppNavigation, useAppRoute } from '../lib/hooks/navigation';
import { headerLeftCloseModal } from '../lib/methods/helpers/navigation/headerActions';
import { type TNavigation } from '../stacks/stackType';
import { useTheme } from '../theme';

const MarkdownTableView = () => {
	const navigation = useAppNavigation<TNavigation, 'MarkdownTableView'>();
	const {
		params: { content, sharedTransitionTag }
	} = useAppRoute<TNavigation, 'MarkdownTableView'>();
	const { colors } = useTheme();
	const { fontScale } = useWindowDimensions();
	const { handleLinkPress, handleLinkLongPress } = useMarkdownLinkPress({});

	useLayoutEffect(() => {
		navigation.setOptions({
			title: I18n.t('Table'),
			...headerLeftCloseModal(navigation, 'markdown-table-view-close')
		});
	}, [navigation]);

	return (
		<ScrollView
			style={{ backgroundColor: colors.surfaceRoom }}
			contentContainerStyle={styles.content}
			testID='markdown-table-view'>
			<Animated.View sharedTransitionTag={sharedTransitionTag}>
				<EnrichedMarkdownText
					markdown={content}
					markdownStyle={buildMarkdownStyle(colors, false, fontScale)}
					flavor='github'
					selectable
					enableTaskListItemToggle={false}
					enableBlockContextMenu={false}
					onLinkPress={event => handleLinkPress(event.url)}
					onLinkLongPress={event => handleLinkLongPress(event.url)}
				/>
			</Animated.View>
		</ScrollView>
	);
};

const styles = StyleSheet.create({
	content: {
		padding: 16
	}
});

export default MarkdownTableView;
