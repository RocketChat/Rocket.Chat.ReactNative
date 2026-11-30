import { StyleSheet, Text, View } from 'react-native';

import { type TActionSheetOptionsItem, useActionSheet } from '~/containers/ActionSheet/Provider';
import { CustomIcon } from '~/containers/CustomIcon';
import * as List from '~/containers/List';
import { checkedStateLabel } from '~/containers/List/native/utils/itemProps';
import I18n from '~/i18n';
import { useTheme } from '~/theme';
import sharedStyles from '~/views/Styles';
import { type TAlertDisplayType } from '..';

const styles = StyleSheet.create({
	rightContainer: {
		flex: 1
	},
	rightTitle: {
		...sharedStyles.textRegular,
		fontSize: 16,
		lineHeight: 24
	},
	rightTitleContainer: {
		flex: 1,
		justifyContent: 'center',
		alignItems: 'flex-end'
	}
});

type TOPTIONS = { label: string; value: TAlertDisplayType; description: string | null }[];

interface IBaseParams {
	value: TAlertDisplayType;
	onChangeValue: (value: TAlertDisplayType) => void;
}

const TEST_ID = 'accessibility-alert-display';
const optionTestID = (value: TAlertDisplayType) => `${TEST_ID}-${value.toLowerCase()}`;

const ListPicker = ({
	value,
	title,
	onChangeValue
}: {
	title: string;
} & IBaseParams) => {
	const { showActionSheet, hideActionSheet } = useActionSheet();
	const { colors } = useTheme();

	const OPTIONS: TOPTIONS = [
		{
			label: I18n.t('A11y_appearance_toasts'),
			value: 'TOAST' as TAlertDisplayType,
			description: I18n.t('A11y_appearance_toast_dismissed_automatically')
		},
		{
			label: I18n.t('A11y_appearance_dialogs'),
			value: 'DIALOG' as TAlertDisplayType,
			description: I18n.t('A11y_appearance_dialog_require_manual_dismissal')
		}
	];

	const option = OPTIONS.find(option => option.value === value) || OPTIONS[0];

	const getOptions = (): TActionSheetOptionsItem[] =>
		OPTIONS.map(i => ({
			title: i.label,
			testID: optionTestID(i.value),
			subtitle: i?.description || undefined,
			accessibilityLabel: `${i.label}. ${i?.description || ''}. ${checkedStateLabel(option?.value === i.value)}`,
			onPress: () => {
				hideActionSheet();
				onChangeValue(i.value);
			},
			right: option?.value === i.value ? () => <CustomIcon name={'check'} size={20} color={colors.strokeHighlight} /> : undefined
		}));

	return (
		<List.Picker
			title={title}
			testID={TEST_ID}
			options={OPTIONS.map(i => ({ label: i.label, value: i.value, testID: optionTestID(i.value) }))}
			selection={option.value}
			onSelectionChange={onChangeValue}>
			<List.Item
				testID={TEST_ID}
				accessibilityLabel={`${title}. ${option?.label}`}
				onPress={() => showActionSheet({ options: getOptions() })}
				title={title}
				translateTitle={false}
				right={() => (
					<View style={styles.rightTitleContainer}>
						<Text style={[styles.rightTitle, { color: colors.fontInfo }]}>{option?.label}</Text>
					</View>
				)}
				rightContainerStyle={styles.rightContainer}
				additionalAccessibilityLabel={option?.label}
			/>
		</List.Picker>
	);
};

export default ListPicker;
