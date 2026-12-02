import { act, renderHook } from '@testing-library/react-native';
import { type ReactNode } from 'react';
import { Provider } from 'react-redux';

import { setEnterpriseModules } from '~/actions/enterpriseModules';
import { setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { updateSettings } from '~/actions/settings';
import { setPreference } from '~/actions/sortPreferences';
import { type ISidebarCategory } from '~/definitions/IUser';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import i18n from '~/i18n';
import { saveSidebarCategories } from '~/lib/services/restApi';
import { createMockedStore } from '~/reducers/mockedStore';
import { useCategoryOrder } from '~/views/CategoryOrderView/hooks/useCategoryOrder';
import { useSidebarCategories } from '~/views/RoomsListView/hooks/useSidebarCategories';
import { buildRoomList, categoryIdOfHeader, CHATS_HEADER } from '~/views/RoomsListView/utils/groupRooms';
import {
	CHANNELS_GROUP,
	CONVERSATIONS_GROUP,
	DEFAULT_GROUP_ORDER,
	DIRECT_MESSAGES_GROUP,
	DISCUSSIONS_GROUP,
	FAVORITES_GROUP,
	getGroupOrder,
	isVisibleGroup,
	SYSTEM_GROUPS,
	TEAMS_GROUP,
	UNREAD_GROUP
} from '~/views/RoomsListView/utils/sidebarGroupOrder';

jest.mock('~/lib/services/restApi', () => ({
	saveSidebarCategories: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/methods/helpers/info', () => ({ showErrorAlert: jest.fn() }));
jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.setTimeout(600_000);

const RULES = [
	'screenShowsStoredOrder',
	'screenListsOnlyRoomsListSections',
	'savedOrderIsDraggedOrder',
	'saveKeepsOtherGroups',
	'singleDragMovesOnlyTheDraggedGroup',
	'roomsListFollowsSavedOrder',
	'savingShownOrderKeepsStoredOrder'
] as const;
type Rule = (typeof RULES)[number];

const DYNAMIC_GROUPS = SYSTEM_GROUPS.filter(id => !DEFAULT_GROUP_ORDER.includes(id));
const CUSTOM_CATEGORIES: Record<string, string> = {
	work: 'Work',
	home: 'Home'
};
const STORED_UNIVERSE = [FAVORITES_GROUP, CONVERSATIONS_GROUP, CHANNELS_GROUP, 'work', 'home', UNREAD_GROUP];
const ADMIN_SECTIONS_ORDERS: (string[] | undefined)[] = [
	undefined,
	[UNREAD_GROUP, CONVERSATIONS_GROUP, DIRECT_MESSAGES_GROUP, CHANNELS_GROUP, DISCUSSIONS_GROUP, TEAMS_GROUP, FAVORITES_GROUP],
	['Open_Livechats', FAVORITES_GROUP, CONVERSATIONS_GROUP, CHANNELS_GROUP]
];
const VISIBILITIES = [
	{ showFavorites: true, groupByType: false },
	{ showFavorites: false, groupByType: false },
	{ showFavorites: true, groupByType: true },
	{ showFavorites: false, groupByType: true }
];
const MAX_EXHAUSTIVE_VISIBLE = Number(process.env.CO_MAX_EXHAUSTIVE_VISIBLE ?? 5);
const SAMPLED_PERMUTATIONS = Number(process.env.CO_SAMPLED_PERMUTATIONS ?? 60);

const storedCategoryOf = (id: string): ISidebarCategory =>
	CUSTOM_CATEGORIES[id] ? { _id: id, name: CUSTOM_CATEGORIES[id] } : { _id: id, name: id, default: true };

const orderedSubsets = (ids: string[]): string[][] => {
	const subsets: string[][] = [[]];
	const extend = (prefix: string[], remaining: string[]) => {
		remaining.forEach((id, index) => {
			const next = [...prefix, id];
			subsets.push(next);
			extend(next, [...remaining.slice(0, index), ...remaining.slice(index + 1)]);
		});
	};
	extend([], ids);
	return subsets;
};

const singleMovedGroup = (before: string[], after: string[]) =>
	sameList(before, after)
		? undefined
		: before.find(id =>
				sameList(
					before.filter(other => other !== id),
					after.filter(other => other !== id)
				)
			);

const permutations = (ids: string[]): string[][] =>
	ids.length <= 1
		? [ids]
		: ids.flatMap((id, index) => permutations([...ids.slice(0, index), ...ids.slice(index + 1)]).map(rest => [id, ...rest]));

const seededRandom = (seed: number) => {
	let state = seed;
	return () => {
		state = (state * 1103515245 + 12345) % 2147483648;
		return state / 2147483648;
	};
};

const sampledPermutations = (ids: string[], seed: number): string[][] => {
	if (ids.length <= MAX_EXHAUSTIVE_VISIBLE) {
		return permutations(ids);
	}
	const random = seededRandom(seed);
	const samples = [ids, [...ids].reverse()];
	ids.forEach(id => {
		samples.push([id, ...ids.filter(other => other !== id)]);
		samples.push([...ids.filter(other => other !== id), id]);
	});
	while (samples.length < SAMPLED_PERMUTATIONS) {
		const shuffled = [...ids];
		for (let index = shuffled.length - 1; index > 0; index -= 1) {
			const swap = Math.floor(random() * (index + 1));
			[shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
		}
		samples.push(shuffled);
	}
	return samples;
};

const roomOf = (group: string): TSubscriptionModel => {
	const base = {
		rid: `room:${group}`,
		name: `room:${group}`,
		t: 'c',
		alert: false,
		unread: 0
	} as Record<string, unknown>;
	switch (group) {
		case FAVORITES_GROUP:
			return { ...base, f: true } as unknown as TSubscriptionModel;
		case TEAMS_GROUP:
			return { ...base, teamMain: true } as unknown as TSubscriptionModel;
		case DISCUSSIONS_GROUP:
			return {
				...base,
				t: 'p',
				prid: 'parent'
			} as unknown as TSubscriptionModel;
		case CHANNELS_GROUP:
			return base as unknown as TSubscriptionModel;
		case DIRECT_MESSAGES_GROUP:
		case CONVERSATIONS_GROUP:
			return { ...base, t: 'd' } as unknown as TSubscriptionModel;
		default:
			return { ...base, category: group } as unknown as TSubscriptionModel;
	}
};

const customNamesOf = (categories: ISidebarCategory[]) =>
	new Map(categories.filter(category => !category.default).map(category => [category._id, category.name]));

type Visibility = { showFavorites: boolean; groupByType: boolean };

const roomsListSections = (
	categories: ISidebarCategory[],
	sectionsOrder: readonly string[],
	visibility: Visibility,
	roomGroups: string[]
) => {
	const roomList = buildRoomList(roomGroups.map(roomOf), {
		groupOrder: getGroupOrder(categories, sectionsOrder),
		customCategoryNames: customNamesOf(categories),
		categoryUnreadOptions: new Map(),
		sectionsOrder,
		showUnread: false,
		isOmnichannelAgent: false,
		collapsedGroups: new Set(),
		...visibility
	});
	const headers = roomList.filter(row => row.separator).map(row => row.rid);
	if (!headers.length && roomList.length) {
		return { sections: [CONVERSATIONS_GROUP], headers };
	}
	return { sections: headers.map(categoryIdOfHeader), headers };
};

const sameList = (left: readonly string[], right: readonly string[]) =>
	left.length === right.length && left.every((id, index) => id === right[index]);

type World = {
	storedIds: string[];
	adminSectionsOrder: string[] | undefined;
	visibility: Visibility;
};

type Failure = { world: World; detail: string; size: number };

it('checks every world', async () => {
	const store = createMockedStore();
	store.dispatch(
		selectServerSuccess({
			server: 'https://a.rocket.chat',
			version: '8.9.0',
			name: 'A'
		})
	);
	store.dispatch(setEnterpriseModules([], true));
	store.dispatch(setUser({ id: 'user-a', sidebarCategories: [] }));
	const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
	const { result } = renderHook(() => ({ order: useCategoryOrder(), sidebar: useSidebarCategories() }), { wrapper: Wrapper });
	const saveMock = jest.mocked(saveSidebarCategories);

	const counts = Object.fromEntries(RULES.map(rule => [rule, 0])) as Record<Rule, number>;
	const shortest: Partial<Record<Rule, Failure>> = {};
	let worldCount = 0;
	let saveCount = 0;

	const fail = (rule: Rule, world: World, size: number, detail: string) => {
		counts[rule] += 1;
		const current = shortest[rule];
		if (!current || size < current.size) {
			shortest[rule] = { world, detail, size };
		}
	};

	const savedOf = async (save: (ids: string[]) => Promise<void>, sentIds: string[]) => {
		saveMock.mockClear();
		await save(sentIds);
		saveCount += 1;
		return saveMock.mock.calls[0]?.[0] as ISidebarCategory[] | undefined;
	};

	for (const storedIds of orderedSubsets(STORED_UNIVERSE)) {
		for (const adminSectionsOrder of ADMIN_SECTIONS_ORDERS) {
			for (const visibility of VISIBILITIES) {
				worldCount += 1;
				const world: World = { storedIds, adminSectionsOrder, visibility };
				const storedCategories = storedIds.map(storedCategoryOf);
				act(() => {
					store.dispatch(setUser({ sidebarCategories: storedCategories }));
					store.dispatch(setPreference(visibility));
					store.dispatch(updateSettings('Accounts_Default_User_Preferences_sidebarSectionsOrder', adminSectionsOrder as any));
				});
				const { order, sidebar } = result.current;
				const { groupOrder, sectionsOrder } = sidebar;
				const customCategoryNames = customNamesOf(storedCategories);
				const visibleGroups = groupOrder.filter(id => isVisibleGroup(id, { customCategoryNames, ...visibility }));
				const draggableRows = order.groups;
				const shownRows = draggableRows;
				const draggableIds = draggableRows.map(row => row.id);
				const shownIds = shownRows.map(row => row.id);
				const size = storedIds.length + visibleGroups.length + ADMIN_SECTIONS_ORDERS.indexOf(adminSectionsOrder);
				const expectedTitle = (id: string) =>
					id === CONVERSATIONS_GROUP ? i18n.t('Chats') : (customCategoryNames.get(id) ?? i18n.t(id));

				if (!sameList(shownIds, visibleGroups) || shownRows.some(row => row.title !== expectedTitle(row.id))) {
					fail(
						'screenShowsStoredOrder',
						world,
						size,
						`stored order shows visible groups as [${visibleGroups}] but the screen lists [${shownRows.map(
							row => `${row.id} "${row.title}"`
						)}]`
					);
				}
				const storedSections = roomsListSections(storedCategories, sectionsOrder, visibility, visibleGroups).sections;
				const notInRoomsList = shownIds.filter(id => !storedSections.includes(id));
				if (notInRoomsList.length) {
					fail(
						'screenListsOnlyRoomsListSections',
						world,
						size,
						`the screen lists [${notInRoomsList}] but the rooms list, with a room in each listed group, shows only sections [${storedSections}]`
					);
				}

				await act(async () => {
					const shownSaved = await savedOf(order.saveOrder, draggableIds);
					const shownSavedOrder = shownSaved ? getGroupOrder(shownSaved, sectionsOrder) : [];
					if (!sameList(shownSavedOrder, groupOrder)) {
						fail(
							'savingShownOrderKeepsStoredOrder',
							world,
							size,
							`group order was [${groupOrder}]; saving the rows as shown (saveOrder([${draggableIds}])) stored [${shownSavedOrder}]`
						);
					}

					for (const dragged of sampledPermutations(visibleGroups, worldCount)) {
						const sentIds = dragged.filter(id => draggableIds.includes(id));
						const saved = await savedOf(order.saveOrder, sentIds);
						if (!saved) {
							fail('savedOrderIsDraggedOrder', world, size, `saveOrder([${sentIds}]) saved nothing`);
							continue;
						}
						const savedOrder = getGroupOrder(saved, sectionsOrder);
						const savedCustomNames = customNamesOf(saved);
						const savedVisible = savedOrder.filter(id =>
							isVisibleGroup(id, {
								customCategoryNames: savedCustomNames,
								...visibility
							})
						);
						if (!sameList(savedVisible, dragged)) {
							fail(
								'savedOrderIsDraggedOrder',
								world,
								size,
								`group order [${groupOrder}], user drags the rows into [${dragged}], screen calls saveOrder([${sentIds}]), the saved visible order is [${savedVisible}]`
							);
						}

						const savedIds = saved.map(category => category._id);
						const problems: string[] = [];
						if (new Set(savedIds).size !== savedIds.length) {
							problems.push(`duplicate ids in saved [${savedIds}]`);
						}
						if (!sameList([...savedOrder].sort(), [...groupOrder].sort())) {
							problems.push(`saved groups [${savedOrder}] are not the groups [${groupOrder}]`);
						}
						const hiddenOrder = groupOrder.filter(id => !visibleGroups.includes(id));
						const savedHiddenOrder = savedOrder.filter(id => !visibleGroups.includes(id));
						if (!sameList(savedHiddenOrder, hiddenOrder)) {
							problems.push(`hidden groups [${hiddenOrder}] saved as [${savedHiddenOrder}]`);
						}
						const expectedDynamic = [
							...storedIds.filter(id => DYNAMIC_GROUPS.includes(id)),
							...sectionsOrder.filter(id => DYNAMIC_GROUPS.includes(id))
						];
						expectedDynamic.filter(id => !savedIds.includes(id)).forEach(id => problems.push(`dynamic ${id} dropped`));
						storedCategories.forEach(category => {
							const kept = saved.find(savedCategory => savedCategory._id === category._id);
							if (!kept || kept.name !== category.name || Boolean(kept.default) !== Boolean(category.default)) {
								problems.push(`stored ${category._id} not kept as stored`);
							}
						});
						if (problems.length) {
							fail(
								'saveKeepsOtherGroups',
								world,
								size,
								`group order [${groupOrder}], drag [${dragged}], saved [${savedIds}]: ${problems.join('; ')}`
							);
						}

						const draggedGroup = singleMovedGroup(visibleGroups, dragged);
						if (draggedGroup !== undefined) {
							const others = (order: string[]) => order.filter(id => id !== draggedGroup);
							if (!sameList(others(savedOrder), others(groupOrder))) {
								fail(
									'singleDragMovesOnlyTheDraggedGroup',
									world,
									size,
									`group order [${groupOrder}], user drags ${draggedGroup} to make [${dragged}], saved group order [${savedOrder}] also moves groups that were not dragged`
								);
							}
						}

						const { sections, headers } = roomsListSections(saved, sectionsOrder, visibility, visibleGroups);
						const expectedSections = savedVisible.filter(id => sections.includes(id));
						const chatsHeaderWrong =
							sections.includes(CONVERSATIONS_GROUP) && headers.length > 0 && !headers.includes(CHATS_HEADER);
						if (!sameList(sections, expectedSections) || chatsHeaderWrong) {
							fail(
								'roomsListFollowsSavedOrder',
								world,
								size,
								`saved visible order [${savedVisible}] but the rooms list shows sections [${sections}] (headers [${headers}])`
							);
						}
					}
				});
			}
		}
	}

	const describeWorld = ({ storedIds, adminSectionsOrder, visibility }: World) =>
		`stored sidebarCategories [${storedIds}], admin sectionsOrder ${
			adminSectionsOrder ? `[${adminSectionsOrder}]` : 'unset (all system groups)'
		}, showFavorites ${visibility.showFavorites}, groupByType ${visibility.groupByType}`;
	const report = [`checked ${worldCount} worlds, ${saveCount} saves`];
	RULES.forEach(rule => {
		const failure = shortest[rule];
		if (failure) {
			report.push(`CO_EXAMPLE ${rule}: ${describeWorld(failure.world)}; ${failure.detail}`);
		}
	});
	report.push(`CO_RESULT ${JSON.stringify(counts)}`);
	process.stdout.write(`${report.join('\n')}\n`);
});
