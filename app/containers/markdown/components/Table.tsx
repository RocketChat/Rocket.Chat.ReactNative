import { useId, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CustomIcon } from '~/containers/CustomIcon';
import I18n from '~/i18n';
import Navigation from '~/lib/navigation/appNavigation';
import { useTheme } from '~/theme';
import MarkdownText from './MarkdownText';

type TTableProps = ComponentProps<typeof MarkdownText>;

const Table = (props: TTableProps) => {
	const { colors } = useTheme();
	const sharedTransitionTag = `markdown-table-${useId()}`;

	const openFullScreen = () => Navigation.navigate('MarkdownTableView', { content: props.content, sharedTransitionTag });

	return (
		<View>
			<Animated.View sharedTransitionTag={sharedTransitionTag} style={styles.table}>
				<MarkdownText {...props} />
			</Animated.View>
			<Pressable
				onPress={openFullScreen}
				hitSlop={8}
				accessibilityRole='button'
				accessibilityLabel={I18n.t('Open_table_full_screen')}
				testID='markdown-table-full-screen'
				style={({ pressed }) => [
					styles.button,
					{ backgroundColor: colors.surfaceLight, borderColor: colors.strokeLight },
					pressed && { backgroundColor: colors.surfaceNeutral }
				]}>
				<CustomIcon name='arrow-expand' size={16} color={colors.fontDefault} />
			</Pressable>
		</View>
	);
};

const BUTTON_GUTTER = 32;

const styles = StyleSheet.create({
	table: {
		marginRight: BUTTON_GUTTER
	},
	button: {
		position: 'absolute',
		top: 0,
		right: 0,
		padding: 4,
		borderRadius: 4,
		borderWidth: StyleSheet.hairlineWidth
	}
});

export default Table;
