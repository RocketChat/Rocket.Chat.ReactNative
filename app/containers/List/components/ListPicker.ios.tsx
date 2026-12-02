import { MenuView } from '@react-native-menu/menu';
import { type AccessibilityProps, StyleSheet, Text, View } from 'react-native';

import { CustomIcon } from '~/containers/CustomIcon';
import { rowStyles } from '~/containers/NativeListRow/styles';
import { useTheme } from '~/theme';
import { useIsNativeList } from '../native/context';
import { useNativeListRowMinHeight } from '../native/hooks/useNativeListRowMinHeight';
import nativeListStyles from '../native/styles';
import { type IListPicker } from './ListPicker';
import { listPickerMenu } from './listPickerMenu';

const CHEVRON_SIZE = 16;

const styles = StyleSheet.create({
	value: {
		flexShrink: 1,
		marginLeft: 'auto',
		fontSize: 17
	}
});

const ListPicker = <T extends string>({ children, title, testID, options, selection, onSelectionChange }: IListPicker<T>) => {
	const { colors } = useTheme();
	const isNativeList = useIsNativeList();
	const minHeight = useNativeListRowMinHeight();

	if (!isNativeList) {
		return children;
	}

	const { selectedLabel, actions, selectAction } = listPickerMenu({ options, selection, onSelectionChange });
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
			testID={testID}
			{...rowAccessibility}>
			<View style={[rowStyles.row, nativeListStyles.row, { minHeight }]}>
				<Text style={[rowStyles.title, nativeListStyles.title, { color: colors.fontDefault }]}>{title}</Text>
				<Text numberOfLines={1} style={[styles.value, { color: colors.fontSecondaryInfo }]}>
					{selectedLabel}
				</Text>
				<CustomIcon name='chevron-down' size={CHEVRON_SIZE} color={colors.fontSecondaryInfo} />
			</View>
		</MenuView>
	);
};

export default ListPicker;
