import { MenuView, type MenuAction, type NativeActionEvent } from '@react-native-menu/menu';
import { type AccessibilityProps, StyleSheet, Text, View } from 'react-native';

import { CustomIcon } from '~/containers/CustomIcon';
import { CONTENT_SPACING } from '~/containers/NativeListRow/constants';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { useTheme } from '~/theme';
import { BASE_HEIGHT } from '../constants';
import { useIsNativeList } from '../native/context';
import nativeListStyles, { ROW_MIN_HEIGHT } from '../native/styles';
import { type IListPicker, type IListPickerOption } from './ListPicker';

const CHEVRON_SIZE = 16;

const styles = StyleSheet.create({
	row: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: CONTENT_SPACING
	},
	title: {
		fontSize: 17,
		fontWeight: '500'
	},
	value: {
		flex: 1,
		fontSize: 17,
		textAlign: 'right'
	}
});

const actionId = <T extends string>(option: IListPickerOption<T>) => option.testID ?? option.value;

const ListPicker = <T extends string>({ children, title, testID, options, selection, onSelectionChange }: IListPicker<T>) => {
	const { colors, theme } = useTheme();
	const { fontScale } = useResponsiveLayout();
	const isNativeList = useIsNativeList();

	if (!isNativeList) {
		return children;
	}

	const selectedLabel = options.find(option => option.value === selection)?.label ?? '';
	const actions: MenuAction[] = options.map(option => ({
		id: actionId(option),
		title: option.label,
		state: option.value === selection ? 'on' : 'off'
	}));

	const rowAccessibility: AccessibilityProps = {
		accessibilityRole: 'button',
		accessibilityLabel: title,
		accessibilityValue: { text: selectedLabel }
	};

	const selectOption = ({ nativeEvent }: NativeActionEvent) => {
		const chosen = options.find(option => actionId(option) === nativeEvent.event);
		if (chosen) {
			onSelectionChange(chosen.value);
		}
	};

	return (
		<MenuView
			actions={actions}
			onPressAction={selectOption}
			shouldOpenOnLongPress={false}
			themeVariant={theme === 'light' ? 'light' : 'dark'}
			testID={testID}
			{...rowAccessibility}>
			<View style={[styles.row, nativeListStyles.row, { minHeight: Math.max(ROW_MIN_HEIGHT, BASE_HEIGHT * fontScale) }]}>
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
