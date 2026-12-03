module.exports = {
	'reorder-guesses-moved-group': {
		file: 'app/views/RoomsListView/utils/sidebarGroupOrder.ts',
		from: 'export const moveGroup = (groupOrder: string[], reorderedGroups: string[], movedGroup: string) => {\n\tconst knownGroups = reorderedGroups.filter(key => groupOrder.includes(key));\n\tconst otherGroups = knownGroups.filter(key => key !== movedGroup);\n\tconst remainingGroups = [...otherGroups];\n\tconst alignedOrder = groupOrder.map(key => (otherGroups.includes(key) ? (remainingGroups.shift() ?? key) : key));\n\tconst alignedVisibleOrder = alignedOrder.filter(key => knownGroups.includes(key));\n\tif (!otherGroups.length || alignedVisibleOrder.join() === knownGroups.join()) {\n\t\treturn alignedOrder;\n\t}\n\tconst nextOrder = alignedOrder.filter(key => key !== movedGroup);\n\tconst previousIndex = alignedVisibleOrder.indexOf(movedGroup);\n\tconst nextIndex = knownGroups.indexOf(movedGroup);\n\tconst position =\n\t\tnextIndex < previousIndex ? nextOrder.indexOf(knownGroups[nextIndex + 1]) : nextOrder.indexOf(knownGroups[nextIndex - 1]) + 1;\n\tnextOrder.splice(position, 0, movedGroup);\n\treturn nextOrder;\n};\n\n',
		to: 'const longestCommonSubsequence = (first: string[], second: string[]): Set<string> => {\n\tconst lengths = first.map(() => second.map(() => 0));\n\tconst lengthAt = (row: number, column: number) => lengths[row]?.[column] ?? 0;\n\tfor (let row = first.length - 1; row >= 0; row -= 1) {\n\t\tfor (let column = second.length - 1; column >= 0; column -= 1) {\n\t\t\tlengths[row][column] =\n\t\t\t\tfirst[row] === second[column]\n\t\t\t\t\t? lengthAt(row + 1, column + 1) + 1\n\t\t\t\t\t: Math.max(lengthAt(row + 1, column), lengthAt(row, column + 1));\n\t\t}\n\t}\n\tconst common = new Set<string>();\n\tlet row = 0;\n\tlet column = 0;\n\twhile (row < first.length && column < second.length) {\n\t\tif (first[row] === second[column]) {\n\t\t\tcommon.add(first[row]);\n\t\t\trow += 1;\n\t\t\tcolumn += 1;\n\t\t} else if (lengthAt(row + 1, column) >= lengthAt(row, column + 1)) {\n\t\t\trow += 1;\n\t\t} else {\n\t\t\tcolumn += 1;\n\t\t}\n\t}\n\treturn common;\n};\n\nexport const moveGroup = (groupOrder: string[], reorderedGroups: string[], _movedGroup?: string) => {\n\tconst knownReorderedGroups = reorderedGroups.filter(key => groupOrder.includes(key));\n\tconst previousOrder = groupOrder.filter(key => knownReorderedGroups.includes(key));\n\tconst unmovedGroups = longestCommonSubsequence(previousOrder, knownReorderedGroups);\n\tconst movedGroups = new Set(knownReorderedGroups.filter(key => !unmovedGroups.has(key)));\n\tconst nextOrder = groupOrder.filter(key => !movedGroups.has(key));\n\tknownReorderedGroups.forEach((key, index) => {\n\t\tif (!movedGroups.has(key)) {\n\t\t\treturn;\n\t\t}\n\t\tconst predecessor = knownReorderedGroups[index - 1];\n\t\tconst position =\n\t\t\tpredecessor === undefined\n\t\t\t\t? nextOrder.findIndex(group => knownReorderedGroups.includes(group))\n\t\t\t\t: nextOrder.indexOf(predecessor) + 1;\n\t\tnextOrder.splice(position, 0, key);\n\t});\n\treturn nextOrder;\n};\n\n'
	},
	'move-ignores-dropped-order': {
		file: 'app/views/RoomsListView/utils/sidebarGroupOrder.ts',
		from: 'export const moveGroup = (groupOrder: string[], reorderedGroups: string[], movedGroup: string) => {\n\tconst knownGroups = reorderedGroups.filter(key => groupOrder.includes(key));\n\tconst otherGroups = knownGroups.filter(key => key !== movedGroup);\n\tconst remainingGroups = [...otherGroups];\n\tconst alignedOrder = groupOrder.map(key => (otherGroups.includes(key) ? (remainingGroups.shift() ?? key) : key));\n\tconst alignedVisibleOrder = alignedOrder.filter(key => knownGroups.includes(key));\n\tif (!otherGroups.length || alignedVisibleOrder.join() === knownGroups.join()) {\n\t\treturn alignedOrder;\n\t}\n\tconst nextOrder = alignedOrder.filter(key => key !== movedGroup);\n\tconst previousIndex = alignedVisibleOrder.indexOf(movedGroup);\n\tconst nextIndex = knownGroups.indexOf(movedGroup);\n\tconst position =\n\t\tnextIndex < previousIndex ? nextOrder.indexOf(knownGroups[nextIndex + 1]) : nextOrder.indexOf(knownGroups[nextIndex - 1]) + 1;\n\tnextOrder.splice(position, 0, movedGroup);\n\treturn nextOrder;\n};\n\n',
		to: 'export const moveGroup = (groupOrder: string[], reorderedGroups: string[], movedGroup: string) => {\n\tconst previousIndex = groupOrder.filter(key => reorderedGroups.includes(key)).indexOf(movedGroup);\n\tconst nextIndex = reorderedGroups.indexOf(movedGroup);\n\tif (previousIndex < 0 || nextIndex === previousIndex) {\n\t\treturn groupOrder;\n\t}\n\tconst nextOrder = groupOrder.filter(key => key !== movedGroup);\n\tconst position =\n\t\tnextIndex < previousIndex\n\t\t\t? nextOrder.indexOf(reorderedGroups[nextIndex + 1])\n\t\t\t: nextOrder.indexOf(reorderedGroups[nextIndex - 1]) + 1;\n\tnextOrder.splice(position, 0, movedGroup);\n\treturn nextOrder;\n};\n\n'
	},
	'reorder-ignores-drag': {
		file: 'app/views/RoomsListView/utils/sidebarGroupOrder.ts',
		from: 'nextOrder.splice(position, 0, movedGroup);',
		to: 'nextOrder.push(movedGroup);'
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
		from: 'moveGroup(groupOrder, orderedIds, movedGroup)',
		to: 'orderedIds'
	},
	'screen-hides-favorites': {
		file: 'app/views/CategoryOrderView/hooks/useCategoryOrder.ts',
		from: 'isVisibleGroup(key, { customCategoryNames, showFavorites, groupByType })',
		to: 'isVisibleGroup(key, { customCategoryNames, showFavorites: false, groupByType })'
	},
	'screen-wrong-custom-title': {
		file: 'app/views/CategoryOrderView/hooks/useCategoryOrder.ts',
		from: 'customCategoryNames.get(key) ?? i18n.t(headerOfGroup(key))',
		to: 'i18n.t(headerOfGroup(key))'
	},
	'screen-pins-chats-last': {
		file: 'app/views/CategoryOrderView/hooks/useCategoryOrder.ts',
		from: '.filter(key => isVisibleGroup(',
		to: ".filter(key => key !== 'Conversations')\n\t\t.filter(key => isVisibleGroup("
	},
	'rooms-list-ignores-group-order': {
		file: 'app/views/RoomsListView/utils/groupRooms.ts',
		from: 'groupRooms(remainingSubscriptions, {\n\t\t\tgroupOrder,',
		to: 'groupRooms(remainingSubscriptions, {\n\t\t\tgroupOrder: [...groupOrder].sort(),'
	},
	'rooms-list-drops-favorites': {
		file: 'app/views/RoomsListView/utils/groupRooms.ts',
		from: 'const rooms = groups.get(key) ?? [];',
		to: 'const rooms = key === FAVORITES_GROUP ? [] : (groups.get(key) ?? []);'
	},
	'rooms-list-chats-header-renamed': {
		file: 'app/views/RoomsListView/utils/groupRooms.ts',
		from: 'export const headerOfGroup = (key: string) => HEADER_BY_CATEGORY_ID[key] ?? key;',
		to: 'export const headerOfGroup = (key: string) => key;'
	}
};
