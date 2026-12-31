import { type ReactElement } from 'react';
import { FlatList, type ViewStyle } from 'react-native';
import { type AnimatedStyle } from 'react-native-reanimated';

import { useAutocompleteParams } from '~/containers/MessageComposer/context';
import { AutocompleteItem } from './AutocompleteItem';
import { useAutocomplete } from '~/containers/MessageComposer/hooks/useAutocomplete';
import { type IAutocompleteItemProps } from '~/containers/MessageComposer/interfaces';
import { AutocompletePreview } from './AutocompletePreview';
import { useComposerRid, useUpdateAutocompleteVisible } from '~/containers/MessageComposer/ComposerStore';
import { useAutocompleteA11yAnnounce } from './useAutocompleteA11yAnnounce';
import { useStyle } from './styles';
import { AutocompleteSurface } from './AutocompleteSurface';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';

export const Autocomplete = ({
	onPress,
	style,
	accessibilityFocusOnInput
}: {
	onPress: IAutocompleteItemProps['onPress'];
	style: AnimatedStyle<ViewStyle>;
	accessibilityFocusOnInput: () => void;
}): ReactElement | null => {
	useAutocompleteA11yAnnounce();

	const rid = useComposerRid();
	const updateAutocompleteVisible = useUpdateAutocompleteVisible();
	const { text, type, params } = useAutocompleteParams();
	const items = useAutocomplete({
		rid,
		text,
		type,
		updateAutocompleteVisible,
		accessibilityFocusOnInput,
		commandParams: params
	});
	const [styles, colors] = useStyle();

	if (items.length === 0 || !type) {
		return null;
	}

	if (type !== '/preview') {
		return (
			<AutocompleteSurface positionStyle={style}>
				<FlatList
					contentContainerStyle={[styles.listContentContainer, hasLiquidGlass && styles.glassListContentContainer]}
					data={items}
					renderItem={({ item }) => <AutocompleteItem item={item} onPress={onPress} />}
					keyboardShouldPersistTaps='always'
					testID='autocomplete'
				/>
			</AutocompleteSurface>
		);
	}

	if (type === '/preview') {
		return (
			<AutocompleteSurface positionStyle={style} backgroundColor={colors.surfaceLight}>
				<FlatList
					contentContainerStyle={styles.listContentContainer}
					style={styles.list}
					horizontal
					data={items}
					renderItem={({ item }) => <AutocompletePreview item={item} onPress={onPress} />}
					keyboardShouldPersistTaps='always'
					testID='autocomplete'
				/>
			</AutocompleteSurface>
		);
	}

	return null;
};
