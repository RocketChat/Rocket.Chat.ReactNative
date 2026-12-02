import {
	DEFAULT_GROUP_ORDER,
	getGroupOrder,
	getSectionsOrder,
	moveGroup,
	SYSTEM_GROUPS,
	toSidebarCategories
} from '../sidebarGroupOrder';

describe('getGroupOrder', () => {
	it('falls back to the default order when nothing is stored', () => {
		expect(getGroupOrder([], SYSTEM_GROUPS)).toEqual(DEFAULT_GROUP_ORDER);
	});

	it('places a new custom category before the system groups', () => {
		expect(getGroupOrder([{ _id: 'work', name: 'Work' }], SYSTEM_GROUPS)).toEqual(['work', ...DEFAULT_GROUP_ORDER]);
	});

	it('keeps a custom category where the user moved it among the system groups', () => {
		const order = getGroupOrder(
			[
				{ _id: 'Favorites', name: 'Favorites', default: true },
				{ _id: 'Teams', name: 'Teams', default: true },
				{ _id: 'Discussions', name: 'Discussions', default: true },
				{ _id: 'Channels', name: 'Channels', default: true },
				{ _id: 'work', name: 'Work' }
			],
			SYSTEM_GROUPS
		);

		expect(order).toEqual(['Favorites', 'Teams', 'Discussions', 'Channels', 'work', 'Direct_Messages', 'Conversations']);
	});

	it('keeps a custom category the user moved below every system group', () => {
		const order = getGroupOrder(
			[...DEFAULT_GROUP_ORDER.map(key => ({ _id: key, name: key, default: true })), { _id: 'work', name: 'Work' }],
			SYSTEM_GROUPS
		);

		expect(order).toEqual([...DEFAULT_GROUP_ORDER, 'work']);
	});

	it('inserts a system group missing from storage before its first stored successor', () => {
		const order = getGroupOrder(
			[
				{ _id: 'Channels', name: 'Channels', default: true },
				{ _id: 'work', name: 'Work' },
				{ _id: 'Favorites', name: 'Favorites', default: true }
			],
			SYSTEM_GROUPS
		);

		expect(order).toEqual(['Teams', 'Discussions', 'Channels', 'work', 'Favorites', 'Direct_Messages', 'Conversations']);
	});

	it('ignores dynamic groups and keeps system groups this app does not know', () => {
		const order = getGroupOrder(
			[
				{ _id: 'Unread', name: 'Unread', default: true },
				{ _id: 'Drafts', name: 'Drafts', default: true },
				{ _id: 'work', name: 'Work' }
			],
			SYSTEM_GROUPS
		);

		expect(order).toEqual(['Drafts', 'work', ...DEFAULT_GROUP_ORDER]);
	});

	it('follows a system group the user moved on web, as web stores it', () => {
		const order = getGroupOrder(
			[
				{ _id: 'Incoming_Calls', name: 'Incoming_Calls', default: true },
				{ _id: 'Incoming_Livechats', name: 'Incoming_Livechats', default: true },
				{ _id: 'Open_Livechats', name: 'Open_Livechats', default: true },
				{ _id: 'On_Hold_Chats', name: 'On_Hold_Chats', default: true },
				{ _id: 'Unread', name: 'Unread', default: true },
				{ _id: 'Direct_Messages', name: 'Direct_Messages', default: true },
				{ _id: 'work', name: 'Work' },
				{ _id: 'Favorites', name: 'Favorites', default: true }
			],
			SYSTEM_GROUPS
		);

		expect(order).toEqual(['Teams', 'Discussions', 'Channels', 'Direct_Messages', 'work', 'Favorites', 'Conversations']);
	});

	it('follows the sections order set by the admin', () => {
		const sectionsOrder = ['Unread', 'Direct_Messages', 'Channels', 'Favorites', 'Teams', 'Discussions', 'Conversations'];

		expect(getGroupOrder([{ _id: 'work', name: 'Work' }], sectionsOrder)).toEqual([
			'work',
			'Direct_Messages',
			'Channels',
			'Favorites',
			'Teams',
			'Discussions',
			'Conversations'
		]);
	});
});

describe('getSectionsOrder', () => {
	it('falls back to every system section when the server sends no order', () => {
		expect(getSectionsOrder(undefined)).toEqual(SYSTEM_GROUPS);
	});

	it('drops keys that are not system sections', () => {
		expect(getSectionsOrder(['Drafts', 'Channels', 'Unread'])).toEqual(['Channels', 'Unread']);
	});
});

describe('moveGroup', () => {
	const typeGroups = ['Teams', 'Discussions', 'Channels', 'Direct_Messages'];

	it('moves Chats above Favorites without moving Favorites among the hidden groups', () => {
		const groupOrder = ['Favorites', ...typeGroups, 'Conversations'];

		expect(moveGroup(groupOrder, ['Conversations', 'Favorites'], 'Conversations')).toEqual([
			'Conversations',
			'Favorites',
			...typeGroups
		]);
	});

	it('moves a group up right before the row it passed', () => {
		const groupOrder = ['Favorites', ...typeGroups, 'Conversations', 'work'];

		expect(moveGroup(groupOrder, ['Favorites', 'work', 'Conversations'], 'work')).toEqual([
			'Favorites',
			...typeGroups,
			'work',
			'Conversations'
		]);
	});

	it('moves a group down right after the row it passed', () => {
		const groupOrder = ['work', 'Favorites', ...typeGroups, 'Conversations'];

		expect(moveGroup(groupOrder, ['Favorites', 'work', 'Conversations'], 'work')).toEqual([
			'Favorites',
			'work',
			...typeGroups,
			'Conversations'
		]);
	});

	it('saves the dropped order when an earlier drop has not reached the screen yet', () => {
		expect(moveGroup(['a', 'b', 'c'], ['c', 'b', 'a'], 'c')).toEqual(['c', 'b', 'a']);
	});

	it('saves the dropped order when another client reordered during the drag', () => {
		expect(moveGroup(['c', 'a', 'b'], ['b', 'a', 'c'], 'a')).toEqual(['b', 'a', 'c']);
	});

	it('leaves the order alone when the group did not move or is unknown', () => {
		const groupOrder = ['Favorites', ...typeGroups, 'Conversations'];

		expect(moveGroup(groupOrder, ['Favorites', 'Conversations'], 'Favorites')).toEqual(groupOrder);
		expect(moveGroup(groupOrder, ['gone', 'Favorites', 'Conversations'], 'gone')).toEqual(groupOrder);
	});
});

describe('toSidebarCategories', () => {
	it('writes the dynamic groups first, then the group order, keeping stored entries', () => {
		const work = { _id: 'work', name: 'Work', showUnreads: true };
		const categories = toSidebarCategories(
			[{ _id: 'Unread', name: 'Unread', default: true }, work],
			['Favorites', 'work'],
			SYSTEM_GROUPS
		);

		expect(categories).toEqual([
			{ _id: 'Unread', name: 'Unread', default: true },
			{ _id: 'Incoming_Calls', name: 'Incoming_Calls', default: true },
			{ _id: 'Incoming_Livechats', name: 'Incoming_Livechats', default: true },
			{ _id: 'Open_Livechats', name: 'Open_Livechats', default: true },
			{ _id: 'On_Hold_Chats', name: 'On_Hold_Chats', default: true },
			{ _id: 'Favorites', name: 'Favorites', default: true },
			work
		]);
	});

	it('keeps a stored system group this app does not know, in place, when saving', () => {
		const channels = { _id: 'Channels', name: 'Channels', default: true };
		const drafts = { _id: 'Drafts', name: 'Drafts', default: true };
		const work = { _id: 'work', name: 'Work' };
		const storedCategories = [channels, drafts, work];

		expect(toSidebarCategories(storedCategories, getGroupOrder(storedCategories, SYSTEM_GROUPS), SYSTEM_GROUPS)).toEqual([
			{ _id: 'Incoming_Calls', name: 'Incoming_Calls', default: true },
			{ _id: 'Incoming_Livechats', name: 'Incoming_Livechats', default: true },
			{ _id: 'Open_Livechats', name: 'Open_Livechats', default: true },
			{ _id: 'On_Hold_Chats', name: 'On_Hold_Chats', default: true },
			{ _id: 'Unread', name: 'Unread', default: true },
			{ _id: 'Favorites', name: 'Favorites', default: true },
			{ _id: 'Teams', name: 'Teams', default: true },
			{ _id: 'Discussions', name: 'Discussions', default: true },
			channels,
			drafts,
			work,
			{ _id: 'Direct_Messages', name: 'Direct_Messages', default: true },
			{ _id: 'Conversations', name: 'Conversations', default: true }
		]);
	});
});
