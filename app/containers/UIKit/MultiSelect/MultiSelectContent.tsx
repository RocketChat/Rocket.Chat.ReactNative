import { useState, memo, type Dispatch, type SetStateAction } from 'react';
import { View } from 'react-native';

import { textInputDebounceTime } from '~/lib/constants/debounceConfig';
import { FormTextInput } from '~/containers/TextInput/FormTextInput';
import { textParser } from '../utils';
import I18n from '~/i18n';
import Items from './Items';
import styles from './styles';
import { useTheme } from '~/theme';
import { type IItemData } from '.';
import { debounce } from '~/lib/methods/helpers/debounce';
import { useActionSheet } from '~/containers/ActionSheet/Provider';

interface IMultiSelectContentProps {
	onSearch?: (keyword: string) => IItemData[] | Promise<IItemData[] | undefined>;
	options?: IItemData[];
	multiselect: boolean;
	select: Dispatch<any>;
	onChange: ({ value }: { value: string[] }) => void;
	setCurrentValue: Dispatch<SetStateAction<string>>;
	onHide: Function;
	selectedItems: IItemData[];
}

const createSearchOrder = () => {
	let latest = 0;
	return {
		start: () => {
			latest += 1;
			return latest;
		},
		isLatest: (searchId: number) => searchId === latest
	};
};

export const MultiSelectContent = memo(
	({ onSearch, options, multiselect, select, onChange, setCurrentValue, onHide, selectedItems }: IMultiSelectContentProps) => {
		const { colors } = useTheme();
		const [selected, setSelected] = useState<IItemData[]>(Array.isArray(selectedItems) ? selectedItems : []);
		const [items, setItems] = useState<IItemData[] | undefined>(options);
		const { hideActionSheet } = useActionSheet();
		const [searchOrder] = useState(createSearchOrder);

		const onSelect = (item: IItemData) => {
			const {
				value,
				text: { text }
			} = item;
			if (multiselect) {
				let newSelect = [];
				if (!selected.find(s => s.value === value)) {
					newSelect = [...selected, item];
				} else {
					newSelect = selected.filter((s: any) => s.value !== value);
				}
				setSelected(newSelect);
				select(newSelect);
				onChange({ value: newSelect.map(s => s.value) });
			} else {
				onChange({ value });
				setCurrentValue(text);
				onHide();
			}
		};

		const handleSearch = debounce(
			async (text: string) => {
				const searchId = searchOrder.start();
				if (onSearch) {
					const res = await onSearch(text);
					if (searchOrder.isLatest(searchId)) {
						setItems(res);
					}
				} else {
					setItems(options?.filter((option: any) => textParser([option.text]).toLowerCase().includes(text.toLowerCase())));
				}
			},
			onSearch ? textInputDebounceTime : 0
		);

		return (
			<View style={styles.actionSheetContainer}>
				<View style={styles.inputStyle}>
					<FormTextInput
						testID='multi-select-search'
						onChangeText={handleSearch}
						placeholder={I18n.t('Search')}
						inputStyle={{ backgroundColor: colors.surfaceLight }}
						onSubmitEditing={() => {
							setTimeout(() => {
								hideActionSheet();
							}, 150);
						}}
					/>
				</View>
				<Items items={items || []} selected={selected} onSelect={onSelect} />
			</View>
		);
	}
);
