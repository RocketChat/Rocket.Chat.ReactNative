import { useLayoutEffect, type ReactElement } from 'react';
import { type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { useDispatch } from 'react-redux';

import Switch from '../containers/Switch';
import { setPreference } from '../actions/sortPreferences';
import { DisplayMode, SortBy } from '../lib/constants/constantDisplayMode';
import * as List from '../containers/List';
import { ICON_SIZE } from '../containers/List/constants';
import SafeAreaView from '../containers/SafeAreaView';
import Radio from '../containers/Radio';
import { type IPreferences } from '../definitions/IPreferences';
import I18n from '../i18n';
import { type DisplayPrefStackParamList } from '../stacks/types';
import { events, logEvent } from '../lib/methods/helpers/log';
import { saveSortPreference } from '../lib/methods/userPreferencesMethods';
import { useAppSelector } from '../lib/hooks/useAppSelector';
import { useIsCustomCategoriesAvailable } from './RoomsListView/hooks/useSidebarCategories';
import { useMasterDetail } from '../lib/hooks/useMasterDetail';
import { headerLeftCloseModal } from '../lib/methods/helpers/navigation/headerActions';
import { haptics } from '../lib/methods/helpers/haptics';

const DisplayPrefsView = (): ReactElement => {
	const navigation = useNavigation<NativeStackNavigationProp<DisplayPrefStackParamList, 'DisplayPrefsView'>>();

	const { sortBy, groupByType, showFavorites, showUnread, showAvatar, displayMode } = useAppSelector(
		state => state.sortPreferences
	);
	const isCustomCategoriesAvailable = useIsCustomCategoriesAvailable();
	const dispatch = useDispatch();
	const isMasterDetail = useMasterDetail();

	useLayoutEffect(() => {
		const isModalRoot = navigation.getState().index === 0;
		navigation.setOptions({
			title: I18n.t('Display'),
			...(isMasterDetail && isModalRoot ? headerLeftCloseModal(navigation, 'display-view-close') : {})
		});
	}, [navigation, isMasterDetail]);

	const setSortPreference = (param: Partial<IPreferences>) => {
		dispatch(setPreference(param));
		saveSortPreference(param);
	};

	const selectSortBy = (order: SortBy) => {
		if (sortBy !== order) {
			haptics.selection();
		}
		setSortPreference({ sortBy: order });
	};

	const selectDisplayMode = (mode: DisplayMode) => {
		if (displayMode !== mode) {
			haptics.selection();
		}
		setSortPreference({ displayMode: mode });
	};

	const pressToggleRow = (isOn: boolean, toggle: () => void) => () => {
		haptics.toggle(!isOn);
		toggle();
	};

	const sortByName = () => {
		logEvent(events.DP_SORT_CHANNELS_BY_NAME);
		selectSortBy(SortBy.Alphabetical);
	};

	const sortByActivity = () => {
		logEvent(events.DP_SORT_CHANNELS_BY_ACTIVITY);
		selectSortBy(SortBy.Activity);
	};

	const toggleCategories = () => {
		logEvent(events.DP_GROUP_CHANNELS_BY_TYPE);
		setSortPreference({ groupByType: !groupByType });
	};

	const toggleGroupByFavorites = () => {
		logEvent(events.DP_GROUP_CHANNELS_BY_FAVORITE);
		setSortPreference({ showFavorites: !showFavorites });
	};

	const toggleUnread = () => {
		logEvent(events.DP_GROUP_CHANNELS_BY_UNREAD);
		setSortPreference({ showUnread: !showUnread });
	};

	const toggleAvatar = () => {
		logEvent(events.DP_TOGGLE_AVATAR);
		setSortPreference({ showAvatar: !showAvatar });
	};

	const displayExpanded = () => {
		logEvent(events.DP_DISPLAY_EXPANDED);
		selectDisplayMode(DisplayMode.Expanded);
	};

	const displayCondensed = () => {
		logEvent(events.DP_DISPLAY_CONDENSED);
		selectDisplayMode(DisplayMode.Condensed);
	};

	const renderCheckBox = (value: boolean, onValueChange: () => void) => (
		<List.Checkbox value={value} onValueChange={onValueChange} />
	);

	const renderAvatarSwitch = (value: boolean) => (
		<Switch accessible={false} value={value} onValueChange={() => toggleAvatar()} testID='display-pref-view-avatar-switch' />
	);

	const renderRadio = (value: boolean) => <Radio check={value} size={ICON_SIZE} />;

	return (
		<SafeAreaView>
			<List.Container testID='display-view-list'>
				{isCustomCategoriesAvailable ? (
					<List.Section>
						<List.Separator />
						<List.Item
							left={() => <List.Icon name='order' />}
							title='Category_order'
							testID='display-pref-view-category-order'
							onPress={() => navigation.navigate('CategoryOrderView')}
							showActionIndicator
						/>
						<List.Separator />
					</List.Section>
				) : null}
				<List.Section title='Display'>
					<List.Separator />
					<List.Item
						left={() => <List.Icon name='view-extended' />}
						title='Expanded'
						testID='display-pref-view-expanded'
						right={() => renderRadio(displayMode === DisplayMode.Expanded)}
						onPress={displayExpanded}
						additionalAccessibilityLabel={displayMode === DisplayMode.Expanded}
						accessibilityRole='radio'
					/>
					<List.Separator />
					<List.Item
						left={() => <List.Icon name='view-medium' />}
						title='Condensed'
						testID='display-pref-view-condensed'
						right={() => renderRadio(displayMode === DisplayMode.Condensed)}
						onPress={displayCondensed}
						additionalAccessibilityLabel={displayMode === DisplayMode.Condensed}
						accessibilityRole='radio'
					/>
					<List.Separator />
					<List.Item
						left={() => <List.Icon name='avatar' />}
						title='Avatars'
						testID='display-pref-view-avatars'
						right={() => renderAvatarSwitch(showAvatar)}
						onPress={pressToggleRow(showAvatar, toggleAvatar)}
						additionalAccessibilityLabel={showAvatar}
						accessibilityRole='switch'
					/>
					<List.Separator />
				</List.Section>

				<List.Section title='Sort_by'>
					<List.Separator />
					<List.Item
						title='Activity'
						testID='display-pref-view-activity'
						left={() => <List.Icon name='clock' />}
						onPress={sortByActivity}
						right={() => renderRadio(sortBy === SortBy.Activity)}
						additionalAccessibilityLabel={sortBy === SortBy.Activity}
						accessibilityRole='radio'
					/>
					<List.Separator />
					<List.Item
						title='Name'
						testID='display-pref-view-name'
						left={() => <List.Icon name='sort-az' />}
						onPress={sortByName}
						right={() => renderRadio(sortBy === SortBy.Alphabetical)}
						additionalAccessibilityLabel={sortBy === SortBy.Alphabetical}
						accessibilityRole='radio'
					/>
					<List.Separator />
				</List.Section>

				<List.Section title='Group_by'>
					<List.Separator />
					<List.Item
						title='Unread'
						testID='display-pref-view-unread'
						left={() => <List.Icon name='flag' />}
						onPress={pressToggleRow(showUnread, toggleUnread)}
						right={() => renderCheckBox(showUnread, toggleUnread)}
						additionalAccessibilityLabel={showUnread}
						accessibilityRole='checkbox'
					/>
					<List.Separator />
					<List.Item
						title='Favorites'
						testID='display-pref-view-favorites'
						left={() => <List.Icon name='star' />}
						onPress={pressToggleRow(showFavorites, toggleGroupByFavorites)}
						right={() => renderCheckBox(showFavorites, toggleGroupByFavorites)}
						additionalAccessibilityLabel={showFavorites}
						accessibilityRole='checkbox'
					/>
					<List.Separator />
					<List.Item
						title='Categories'
						testID='display-pref-view-categories'
						left={() => <List.Icon name='group-by-type' />}
						onPress={pressToggleRow(groupByType, toggleCategories)}
						right={() => renderCheckBox(groupByType, toggleCategories)}
						additionalAccessibilityLabel={groupByType}
						accessibilityRole='checkbox'
					/>
					<List.Separator />
				</List.Section>
			</List.Container>
		</SafeAreaView>
	);
};

export default DisplayPrefsView;
