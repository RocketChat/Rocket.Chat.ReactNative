import type { ViewStyle } from 'react-native';

import i18n from '~/i18n';
import ListItem, { type IListItem } from './ListItem';
import ListIcon from './ListIcon';
import { useTheme } from '~/theme';
import Radio from '~/containers/Radio';
import { useIsNativeList } from '../native/context';
import { haptics } from '~/lib/methods/helpers/haptics';

interface IListRadio extends IListItem {
	value: any;
	isSelected: boolean;
	style?: ViewStyle;
}

const ListRadio = ({ value: _, isSelected, onPress, ...rest }: IListRadio) => {
	const { colors } = useTheme();
	const isNativeList = useIsNativeList();

	const onPressWithSelectionHaptic = (...pressArguments: unknown[]) => {
		if (!isSelected) {
			haptics.selection();
		}
		onPress?.(...pressArguments);
	};

	const iconName = isSelected ? 'radio-checked' : 'radio-unchecked';
	const iconColor = isSelected ? colors.badgeBackgroundLevel2 : colors.strokeMedium;

	return (
		<ListItem
			{...rest}
			onPress={onPress ? onPressWithSelectionHaptic : undefined}
			right={() => (isNativeList ? <Radio check={isSelected} /> : <ListIcon name={iconName} color={iconColor} />)}
			additionalAccessibilityLabel={isSelected ? i18n.t('Selected') : i18n.t('Unselected')}
			accessibilityRole='radio'
		/>
	);
};

export default ListRadio;
