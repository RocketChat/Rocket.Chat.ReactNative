import { shallowEqual } from 'react-redux';

import i18n from '~/i18n';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { isVisibleGroup, moveGroup, toSidebarCategories } from '~/views/RoomsListView/utils/sidebarGroupOrder';
import { headerOfGroup } from '~/views/RoomsListView/utils/groupRooms';
import { useSidebarCategories } from '~/views/RoomsListView/hooks/useSidebarCategories';
import { useSaveSidebarCategories } from '~/views/RoomsListView/hooks/useSaveSidebarCategories';
import { alertCategoryError } from '~/views/CategorySettingsView/utils/alertCategoryError';

export interface ICategoryOrderGroup {
	id: string;
	title: string;
}

export const useCategoryOrder = () => {
	const saveOptimistically = useSaveSidebarCategories();
	const { storedCategories, customCategoryNames, sectionsOrder, groupOrder } = useSidebarCategories();
	const { showFavorites, groupByType } = useAppSelector(state => state.sortPreferences, shallowEqual);
	const groups: ICategoryOrderGroup[] = groupOrder
		.filter(key => isVisibleGroup(key, { customCategoryNames, showFavorites, groupByType }))
		.map(key => ({ id: key, title: customCategoryNames.get(key) ?? i18n.t(headerOfGroup(key)) }));

	const saveOrder = async (orderedIds: string[], movedGroup: string) => {
		const sidebarCategories = toSidebarCategories(storedCategories, moveGroup(groupOrder, orderedIds, movedGroup), sectionsOrder);
		await saveOptimistically(sidebarCategories, { ignoreSupersededFailure: true }).catch(alertCategoryError);
	};

	return { groups, saveOrder };
};
