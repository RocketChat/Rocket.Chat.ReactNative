import { shallowEqual, useDispatch } from 'react-redux';

import { setPreference } from '~/actions/sortPreferences';
import { type IPreferences } from '~/definitions/IPreferences';
import { type DisplayMode, type SortBy } from '~/lib/constants/constantDisplayMode';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { saveSortPreference } from '~/lib/methods/userPreferencesMethods';
import { haptics } from '~/lib/methods/helpers/haptics';

export const useDisplayShortcuts = () => {
	const dispatch = useDispatch();
	const { displayMode, showAvatar, sortBy } = useAppSelector(state => state.sortPreferences, shallowEqual);

	const setSortPreference = (preference: Partial<IPreferences>) => {
		dispatch(setPreference(preference));
		saveSortPreference(preference);
	};

	const setDisplayMode = (mode: DisplayMode) => {
		if (displayMode !== mode) {
			haptics.selection();
		}
		setSortPreference({ displayMode: mode });
	};

	const setSortBy = (order: SortBy) => {
		if (sortBy !== order) {
			haptics.selection();
		}
		setSortPreference({ sortBy: order });
	};

	return {
		displayMode,
		showAvatar,
		sortBy,
		setDisplayMode,
		toggleAvatar: () => setSortPreference({ showAvatar: !showAvatar }),
		setSortBy
	};
};
