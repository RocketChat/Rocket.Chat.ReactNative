import { useEffect, useState, memo } from 'react';
import { Text, type TextStyle } from 'react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import Button from '~/containers/Button';
import { useTheme } from '~/theme';
import { type IText } from '../interfaces';
import Chips from './Chips';
import Input from './Input';
import styles from './styles';
import { useActionSheet } from '~/containers/ActionSheet/Provider';
import { MultiSelectContent } from './MultiSelectContent';

export interface IItemData {
	value: any;
	text: { text: string };
	imageUrl?: string;
}

interface IMultiSelectWithMultiSelect extends IMultiSelect {
	multiselect: true;
	selectedItems?: IItemData[];
	onChange: ({ value, items }: { value: string[]; items: IItemData[] }) => void;
}

interface IMultiSelectWithoutMultiSelect extends IMultiSelect {
	multiselect?: false;
	selectedItems?: never;
	onChange: ({ value, items }: { value: any; items: IItemData[] }) => void;
}

interface IMultiSelect {
	options?: IItemData[];
	placeholder?: IText;
	context?: BlockContext;
	loading?: boolean;
	onSearch?: (keyword: string) => IItemData[] | Promise<IItemData[] | undefined>;
	onClose?: () => void;
	inputStyle?: TextStyle;
	value?: any[];
	disabled?: boolean;
	innerInputStyle?: object;
	testID?: string;
}

export const MultiSelect = memo(
	({
		options = [],
		onChange,
		placeholder = { text: 'Search' },
		context,
		loading,
		value: values,
		selectedItems,
		multiselect = false,
		onSearch,
		onClose = () => {},
		disabled,
		inputStyle,
		innerInputStyle,
		testID
	}: IMultiSelectWithMultiSelect | IMultiSelectWithoutMultiSelect) => {
		const { colors } = useTheme();
		const [internalSelected, select] = useState<IItemData[]>(Array.isArray(values) ? values : []);
		const selected = selectedItems ?? internalSelected;
		const [currentValue, setCurrentValue] = useState('');

		const { showActionSheet, hideActionSheet } = useActionSheet();

		useEffect(() => {
			if (Array.isArray(values)) {
				select(values);
			}
		}, []);

		useEffect(() => {
			if (values && values.length && !multiselect) {
				setCurrentValue(values[0].text);
			}
		}, []);

		const onShow = () => {
			showActionSheet({
				children: (
					<MultiSelectContent
						options={options}
						onSearch={onSearch}
						select={select}
						onChange={onChange}
						setCurrentValue={setCurrentValue}
						onHide={onHide}
						multiselect={multiselect}
						selectedItems={selected}
					/>
				),
				onClose
			});
		};
		const onHide = () => {
			onClose();
			hideActionSheet();
		};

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
				select(newSelect);
				onChange({ value: newSelect.map(s => s.value), items: newSelect });
			} else {
				onChange({ value, items: [item] });
				setCurrentValue(text);
			}
		};

		let button = multiselect ? (
			<Button title={`${selected.length} selecteds`} onPress={onShow} loading={loading} testID={testID} />
		) : (
			<Input
				onPress={onShow}
				loading={loading}
				disabled={disabled}
				inputStyle={inputStyle}
				innerInputStyle={innerInputStyle}
				testID={testID}>
				<Text style={[styles.pickerText, { color: currentValue ? colors.fontTitlesLabels : colors.fontSecondaryInfo }]}>
					{currentValue || placeholder.text}
				</Text>
			</Input>
		);

		if (context === BlockContext.FORM) {
			button = (
				<Input
					onPress={onShow}
					loading={loading}
					disabled={disabled}
					inputStyle={inputStyle}
					innerInputStyle={innerInputStyle}
					testID={testID}>
					{selected.length ? (
						<Chips items={selected} onSelect={(item: any) => (disabled ? {} : onSelect(item))} />
					) : (
						<Text style={[styles.pickerText, { color: colors.fontSecondaryInfo }]}>{placeholder.text}</Text>
					)}
				</Input>
			);
		}

		return <>{button}</>;
	}
);
