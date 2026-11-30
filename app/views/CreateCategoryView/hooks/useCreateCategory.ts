import { useState } from 'react';
import { useDispatch } from 'react-redux';

import { setUser } from '~/actions/login';
import { LISTENER } from '~/containers/Toast';
import { type ISidebarCategory } from '~/definitions/IUser';
import I18n from '~/i18n';
import { useCaptureSession } from '~/lib/hooks/useCaptureSession';
import EventEmitter from '~/lib/methods/helpers/events';
import { showErrorAlert } from '~/lib/methods/helpers/info';
import log from '~/lib/methods/helpers/log';
import { random } from '~/lib/methods/helpers/random';
import Navigation from '~/lib/navigation/appNavigation';
import { saveSidebarCategories, setRoomsCategory } from '~/lib/services/restApi';
import { alertCategoryError } from '~/views/CategorySettingsView/utils/alertCategoryError';
import { toSidebarCategories } from '~/views/RoomsListView/utils/sidebarGroupOrder';
import { useShowCustomCategories } from '~/views/RoomsListView/hooks/useShowCustomCategories';
import { useSidebarCategories } from '~/views/RoomsListView/hooks/useSidebarCategories';

export const prependCategory = (
	storedCategories: ISidebarCategory[],
	groupOrder: string[],
	sectionsOrder: readonly string[],
	category: ISidebarCategory
): ISidebarCategory[] =>
	toSidebarCategories(
		[...storedCategories.filter(stored => stored._id !== category._id), category],
		[category._id, ...groupOrder.filter(groupId => groupId !== category._id)],
		sectionsOrder
	);

const alertRoomsNotAdded = (error: unknown) => {
	log(error);
	showErrorAlert(I18n.t('Category_created_rooms_not_added'), I18n.t('Oops'));
};

export const useCreateCategory = () => {
	const dispatch = useDispatch();
	const captureSession = useCaptureSession();
	const { storedCategories, sectionsOrder, groupOrder } = useSidebarCategories();
	const showCustomCategories = useShowCustomCategories();
	const [creating, setCreating] = useState(false);
	const [categoryId] = useState(() => random(17));

	const createCategory = async (name: string, roomIds: string[]) => {
		const isSameSession = captureSession();
		const category: ISidebarCategory = { _id: categoryId, name: name.trim() };
		const sidebarCategories = prependCategory(storedCategories, groupOrder, sectionsOrder, category);
		setCreating(true);
		try {
			await saveSidebarCategories(sidebarCategories);
		} catch (error) {
			alertCategoryError(error);
			setCreating(false);
			return;
		}
		if (isSameSession()) {
			dispatch(setUser({ sidebarCategories }));
			showCustomCategories();
			if (roomIds.length > 0) {
				await setRoomsCategory(roomIds, category._id).catch(alertRoomsNotAdded);
			}
		}
		setCreating(false);
		EventEmitter.emit(LISTENER, { message: I18n.t('Category_created'), outcome: 'success' });
		Navigation.popTo('DrawerNavigator');
	};

	return { createCategory, creating, categoryId };
};
