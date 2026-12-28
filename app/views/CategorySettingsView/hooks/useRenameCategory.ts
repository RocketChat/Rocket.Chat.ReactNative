import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';

import I18n from '~/i18n';
import { showToast } from '~/lib/methods/helpers/showToast';
import { alertCategoryError } from '../utils/alertCategoryError';
import { useSidebarCategoriesUpdate } from './useSidebarCategoriesUpdate';

export const useRenameCategory = (categoryId: string) => {
	const navigation = useNavigation();
	const { updateCategory } = useSidebarCategoriesUpdate(categoryId);
	const [saving, setSaving] = useState(false);

	const rename = async (name: string) => {
		setSaving(true);
		try {
			await updateCategory({ name: name.trim() });
			showToast(I18n.t('Category_saved'));
			navigation.goBack();
		} catch (error) {
			alertCategoryError(error);
		} finally {
			setSaving(false);
		}
	};

	return { rename, saving };
};
