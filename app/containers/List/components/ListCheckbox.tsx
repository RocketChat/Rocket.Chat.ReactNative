import { type ReactElement } from 'react';
import { Switch } from 'react-native';

import { useTheme } from '~/theme';
import ListIcon from './ListIcon';
import { useIsNativeList } from '../native/context';

export interface IListCheckbox {
	value: boolean;
	onValueChange: (value: boolean) => void;
	testID?: string;
}

const ListCheckbox = ({ value, onValueChange, testID }: IListCheckbox): ReactElement => {
	const { colors } = useTheme();
	const isNativeList = useIsNativeList();

	if (isNativeList) {
		return <Switch value={value} onValueChange={onValueChange} testID={testID} trackColor={{ true: colors.strokeHighlight }} />;
	}

	return <ListIcon name={value ? 'checkbox-checked' : 'checkbox-unchecked'} color={value ? colors.strokeHighlight : ''} />;
};

ListCheckbox.displayName = 'List.Checkbox';

export default ListCheckbox;
