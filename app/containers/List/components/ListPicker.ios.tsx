import { MenuView } from '@react-native-menu/menu';
import { type AccessibilityProps, StyleSheet, Text, View } from 'react-native';

import { CustomIcon } from '~/containers/CustomIcon';
import { CONTENT_SPACING } from '~/containers/NativeListRow/constants';
import { useTheme } from '~/theme';
import { useIsNativeList } from '../native/context';
import { useNativeListRowMinHeight } from '../native/hooks/useNativeListRowMinHeight';
import nativeListStyles from '../native/styles';
import { type IListPicker } from './ListPicker';
import { useListPickerMenu } from './useListPickerMenu';

const CHEVRON_SIZE = 16;

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: CONTENT_SPACING
	},
	title: {
		flexShrink: 1,
		fontSize: 17,
		fontWeight: '500'
	},
	value: {
		flexShrink: 1,
		marginLeft: 'auto',
		fontSize: 17
	}
});

const ListPicker = <T extends string>({ children, title, testID, options, selection, onSelectionChange }: IListPicker<T>) => {
	const { colors, theme } = useTheme();
	const isNativeList = useIsNativeList();
	const minHeight = useNativeListRowMinHeight();
	const { selectedLabel, actions, selectAction } = useListPickerMenu({ options, selection, onSelectionChange });

	if (!isNativeList) {
		return children;
	}

	const rowAccessibility: AccessibilityProps = {
		accessibilityRole: 'button',
		accessibilityLabel: title,
		accessibilityValue: { text: selectedLabel }
	};

	return (
		<MenuView
			actions={actions}
			onPressAction={selectAction}
			shouldOpenOnLongPress={false}
			preferredMenuElementOrder='fixed'
			themeVariant={theme === 'light' ? 'light' : 'dark'}
			testID={testID}
			{...rowAccessibility}>
			<View style={[styles.row, nativeListStyles.row, { minHeight }]}>
				<Text style={[styles.title, nativeListStyles.title, { color: colors.fontDefault }]}>{title}</Text>
				<Text numberOfLines={1} style={[styles.value, { color: colors.fontSecondaryInfo }]}>
					{selectedLabel}
				</Text>
				<CustomIcon name='chevron-down' size={CHEVRON_SIZE} color={colors.fontSecondaryInfo} />
			</View>
		</MenuView>
	);
};

export default ListPicker;
