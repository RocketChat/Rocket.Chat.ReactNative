module.exports = {
	'reorder-ignores-drag': {
		file: 'app/views/RoomsListView/utils/sidebarGroupOrder.ts',
		from: '(remainingGroups.shift() ?? key)',
		to: 'key'
	},
	'save-drops-stored-dynamic-groups': {
		file: 'app/views/RoomsListView/utils/sidebarGroupOrder.ts',
		from: 'const dynamicGroups = [...new Set([...storedDynamicGroups, ...dynamicSections])];',
		to: 'const dynamicGroups = [...new Set(dynamicSections)];'
	},
	'save-forgets-stored-fields': {
		file: 'app/views/RoomsListView/utils/sidebarGroupOrder.ts',
		from: 'storedById.get(id) ?? { _id: id, name: id, default: true }',
		to: '({ _id: id, name: id, default: true })'
	},
	'save-drops-hidden-groups': {
		file: 'app/views/CategoryOrderView/hooks/useCategoryOrder.ts',
		from: 'reorderGroups(groupOrder, ',
		to: '('
	},
	'screen-hides-favorites': {
		file: 'app/views/CategoryOrderView/hooks/useCategoryOrder.ts',
		from: 'isVisibleGroup(key, { customCategoryNames, showFavorites, groupByType })',
		to: 'isVisibleGroup(key, { customCategoryNames, showFavorites: false, groupByType })'
	},
	'screen-wrong-custom-title': {
		file: 'app/views/CategoryOrderView/hooks/useCategoryOrder.ts',
		from: 'customCategoryNames.get(key) ?? i18n.t(key)',
		to: 'i18n.t(key)'
	},
	'rooms-list-ignores-group-order': {
		file: 'app/views/RoomsListView/utils/groupRooms.ts',
		from: 'groupRooms(remainingSubscriptions, {\n\t\t\tgroupOrder,',
		to: 'groupRooms(remainingSubscriptions, {\n\t\t\tgroupOrder: [...groupOrder].sort(),'
	},
	'rooms-list-chats-header-renamed': {
		file: 'app/views/RoomsListView/utils/groupRooms.ts',
		from: 'key === CONVERSATIONS_GROUP ? CHATS_HEADER : key',
		to: 'key'
	}
};
