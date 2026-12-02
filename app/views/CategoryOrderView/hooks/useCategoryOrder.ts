import { shallowEqual } from 'react-redux';

import i18n from '~/i18n';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import {
	CONVERSATIONS_GROUP,
	isVisibleGroup,
	reorderGroups,
	toSidebarCategories
} from '~/views/RoomsListView/utils/sidebarGroupOrder';
import { useSidebarCategories } from '~/views/RoomsListView/hooks/useSidebarCategories';
import { useSaveSidebarCategories } from '~/views/RoomsListView/hooks/useSaveSidebarCategories';
import { alertCategoryError } from '~/views/CategorySettingsView/utils/alertCategoryError';

export interface ICategoryOrderGroup {
	id: string;
	title: string;
}

const groupTitle = (key: string, customCategoryNames: Map<string, string>) =>
	customCategoryNames.get(key) ?? i18n.t(key === CONVERSATIONS_GROUP ? 'Chats' : key);

export const useCategoryOrder = () => {
	const saveOptimistically = useSaveSidebarCategories();
	const { storedCategories, customCategoryNames, sectionsOrder, groupOrder } = useSidebarCategories();
	const { showFavorites, groupByType } = useAppSelector(state => state.sortPreferences, shallowEqual);
	const groups: ICategoryOrderGroup[] = groupOrder
		.filter(key => isVisibleGroup(key, { customCategoryNames, showFavorites, groupByType }))
		.map(key => ({ id: key, title: groupTitle(key, customCategoryNames) }));

	const saveOrder = async (orderedIds: string[]) => {
		const sidebarCategories = toSidebarCategories(storedCategories, reorderGroups(groupOrder, orderedIds), sectionsOrder);
		await saveOptimistically(sidebarCategories, { ignoreSupersededFailure: true }).catch(alertCategoryError);
	};

	return { groups, saveOrder };
};
