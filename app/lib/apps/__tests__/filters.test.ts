import { type IAppActionButton, RoomTypeFilter, UIActionButtonContext } from '../definitions';
import {
	applyAuthFilter,
	applyCategoryFilter,
	applyRoomFilter,
	collectPermissions,
	collectRoles,
	indexRoleIdsByName
} from '../filters';

const button = (overrides: Partial<IAppActionButton> = {}): IAppActionButton => ({
	appId: 'app-id',
	actionId: 'action-id',
	context: UIActionButtonContext.MESSAGE_BOX_ACTION,
	labelI18n: 'label',
	...overrides
});

describe('applyRoomFilter', () => {
	test('a button with no roomTypes shows everywhere', () => {
		expect(applyRoomFilter(button(), { t: 'd' })).toBe(true);
	});

	test.each([
		[RoomTypeFilter.PUBLIC_CHANNEL, { t: 'c' }],
		[RoomTypeFilter.PRIVATE_CHANNEL, { t: 'p' }],
		[RoomTypeFilter.PUBLIC_TEAM, { t: 'c', teamMain: true }],
		[RoomTypeFilter.PRIVATE_TEAM, { t: 'p', teamMain: true }],
		[RoomTypeFilter.PUBLIC_DISCUSSION, { t: 'c', prid: 'parent' }],
		[RoomTypeFilter.PRIVATE_DISCUSSION, { t: 'p', prid: 'parent' }],
		[RoomTypeFilter.DIRECT, { t: 'd' }],
		[RoomTypeFilter.DIRECT_MULTIPLE, { t: 'd', uids: ['a', 'b', 'c'] }],
		[RoomTypeFilter.LIVE_CHAT, { t: 'l' }]
	])('%s matches its room', (roomType, room) => {
		expect(applyRoomFilter(button({ when: { roomTypes: [roomType] } }), room)).toBe(true);
	});

	test('a team filter does not match a plain channel of the same type', () => {
		expect(applyRoomFilter(button({ when: { roomTypes: [RoomTypeFilter.PUBLIC_TEAM] } }), { t: 'c' })).toBe(false);
	});

	test('a 1-on-1 DM is not a multiple direct message', () => {
		expect(applyRoomFilter(button({ when: { roomTypes: [RoomTypeFilter.DIRECT_MULTIPLE] } }), { t: 'd', uids: ['a', 'b'] })).toBe(
			false
		);
	});
});

describe('applyCategoryFilter', () => {
	test('an uncategorised button belongs to default', () => {
		expect(applyCategoryFilter(button(), 'default')).toBe(true);
		expect(applyCategoryFilter(button(), 'ai')).toBe(false);
	});

	test('an ai button is kept out of default', () => {
		expect(applyCategoryFilter(button({ category: 'ai' }), 'ai')).toBe(true);
		expect(applyCategoryFilter(button({ category: 'ai' }), 'default')).toBe(false);
	});
});

describe('applyAuthFilter', () => {
	const auth = {
		userRoles: new Set(['user', 'leader']),
		roomRoles: new Set(['owner']),
		permissions: new Map([
			['pin-message', ['leader']],
			['delete-p', ['admin']],
			['edit-room', ['owner']]
		]),
		roleIdsByName: new Map<string, string[]>()
	};

	test('a button with no conditions always passes', () => {
		expect(applyAuthFilter(button(), auth)).toBe(true);
	});

	test('a role or permission named like a built-in object key is not held', () => {
		expect(applyAuthFilter(button({ when: { hasOneRole: ['constructor'] } }), auth)).toBe(false);
		expect(applyAuthFilter(button({ when: { hasOnePermission: ['constructor'] } }), auth)).toBe(false);
	});

	test('hasOnePermission passes when any listed permission is granted by a held role', () => {
		expect(applyAuthFilter(button({ when: { hasOnePermission: ['delete-p', 'pin-message'] } }), auth)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasOnePermission: ['delete-p'] } }), auth)).toBe(false);
	});

	test('hasAllPermissions requires every listed permission', () => {
		expect(applyAuthFilter(button({ when: { hasAllPermissions: ['pin-message'] } }), auth)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasAllPermissions: ['pin-message', 'delete-p'] } }), auth)).toBe(false);
	});

	test('permissions are granted by workspace roles only, as on web', () => {
		expect(applyAuthFilter(button({ when: { hasOnePermission: ['edit-room'] } }), auth)).toBe(false);
	});

	test('an unknown permission is treated as not granted', () => {
		expect(applyAuthFilter(button({ when: { hasOnePermission: ['never-synced'] } }), auth)).toBe(false);
	});

	test('role conditions read the merged workspace and subscription roles', () => {
		expect(applyAuthFilter(button({ when: { hasOneRole: ['owner'] } }), auth)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasAllRoles: ['user', 'owner'] } }), auth)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasOneRole: ['leader'] } }), auth)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasAllRoles: ['user', 'admin'] } }), auth)).toBe(false);
	});

	test('a custom role referenced by name matches the random id the user holds', () => {
		const custom = {
			...auth,
			userRoles: new Set(['user', 'custom-id']),
			roleIdsByName: new Map([['ManagerAssistant', ['custom-id']]])
		};
		expect(applyAuthFilter(button({ when: { hasOneRole: ['ManagerAssistant'] } }), custom)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasAllRoles: ['user', 'ManagerAssistant'] } }), custom)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasOneRole: ['custom-id'] } }), custom)).toBe(true);
		expect(applyAuthFilter(button({ when: { hasOneRole: ['ManagerAssistant'] } }), auth)).toBe(false);
	});
});

describe('indexRoleIdsByName', () => {
	test('maps a custom role name to its id', () => {
		expect(
			indexRoleIdsByName([
				{ id: 'custom-id', name: 'ManagerAssistant' },
				{ id: 'admin', name: 'admin' }
			])
		).toEqual(new Map([['ManagerAssistant', ['custom-id']]]));
	});

	test('keeps every id for a name shared by a stale and a current role', () => {
		const roleIdsByName = indexRoleIdsByName([
			{ id: 'stale-id', name: 'ManagerAssistant' },
			{ id: 'current-id', name: 'ManagerAssistant' }
		]);
		expect(roleIdsByName).toEqual(new Map([['ManagerAssistant', ['stale-id', 'current-id']]]));
		expect(
			applyAuthFilter(button({ when: { hasOneRole: ['ManagerAssistant'] } }), {
				userRoles: new Set(['user', 'current-id']),
				roomRoles: new Set(),
				permissions: new Map(),
				roleIdsByName
			})
		).toBe(true);
	});

	test('a known id wins over another role named the same', () => {
		expect(
			indexRoleIdsByName([
				{ id: 'admin', name: 'admin' },
				{ id: 'impostor-id', name: 'admin' }
			])
		).toEqual(new Map());
	});

	test('skips roles without a name', () => {
		expect(indexRoleIdsByName([{ id: 'custom-id' }])).toEqual(new Map());
	});

	test('indexes roles named like built-in object keys', () => {
		const roleIdsByName = indexRoleIdsByName([
			{ id: 'constructor-id', name: 'constructor' },
			{ id: 'proto-id', name: '__proto__' }
		]);
		expect(roleIdsByName).toEqual(
			new Map([
				['constructor', ['constructor-id']],
				['__proto__', ['proto-id']]
			])
		);
	});
});

describe('collectRoles', () => {
	test('gathers every referenced role once', () => {
		const buttons = [button({ when: { hasOneRole: ['a', 'b'] } }), button({ when: { hasAllRoles: ['b', 'c'] } }), button()];
		expect(collectRoles(buttons).sort()).toEqual(['a', 'b', 'c']);
	});
});

describe('collectPermissions', () => {
	test('gathers every referenced permission once', () => {
		const buttons = [
			button({ when: { hasOnePermission: ['a', 'b'] } }),
			button({ when: { hasAllPermissions: ['b', 'c'] } }),
			button()
		];
		expect(collectPermissions(buttons).sort()).toEqual(['a', 'b', 'c']);
	});
});
