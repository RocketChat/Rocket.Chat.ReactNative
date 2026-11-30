import { type MenuAction, type NativeActionEvent } from '@react-native-menu/menu';

import { type IListPicker } from './ListPicker';

type TListPickerMenuParams<T extends string> = Pick<IListPicker<T>, 'options' | 'selection' | 'onSelectionChange'>;

export const useListPickerMenu = <T extends string>({ options, selection, onSelectionChange }: TListPickerMenuParams<T>) => {
	const selectedLabel = options.find(option => option.value === selection)?.label ?? '';

	const actions: MenuAction[] = options.map((option, index) => ({
		id: String(index),
		title: option.label,
		state: option.value === selection ? 'on' : 'off'
	}));

	const selectAction = ({ nativeEvent }: NativeActionEvent) => {
		const chosen = options[Number(nativeEvent.event)];
		if (chosen) {
			onSelectionChange(chosen.value);
		}
	};

	return { selectedLabel, actions, selectAction };
};
