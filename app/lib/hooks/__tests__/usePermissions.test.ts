import { act, renderHook, waitFor } from '@testing-library/react-native';

import database from '~/lib/database';
import { store as reduxStore } from '~/lib/store/auxStore';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { usePermissions } from '../usePermissions';

let mockState: any;
jest.mock('../useAppSelector', () => ({
	useAppSelector: (selector: (state: any) => unknown) => selector(mockState)
}));

jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: { get: jest.fn() } } }));
jest.mock('~/lib/store/auxStore', () => ({ store: { getState: jest.fn() } }));
jest.mock('~/lib/database/services/Subscription', () => ({ getSubscriptionByRoomId: jest.fn() }));

const mockGet = database.active.get as jest.Mock;
const mockGetState = reduxStore.getState as jest.Mock;
const mockGetSubscriptionByRoomId = getSubscriptionByRoomId as jest.Mock;

const PERMISSION = 'toggle-room-e2e-encryption';

const configureRoles = ({
	userRoles,
	subRoles,
	permissionRoles
}: {
	userRoles: string[];
	subRoles: string[];
	permissionRoles: string[];
}) => {
	mockState = {
		login: { user: { roles: userRoles } },
		permissions: { [PERMISSION]: permissionRoles }
	};
	mockGetState.mockReturnValue({ login: { user: { roles: userRoles } } });

	const subRecord = {
		roles: subRoles,
		observe: () => ({
			subscribe: (cb: (sub: any) => void) => {
				cb({ roles: subRoles });
				return { unsubscribe: jest.fn() };
			}
		})
	};
	mockGetSubscriptionByRoomId.mockResolvedValue(subRecord);
	mockGet.mockImplementation(() => ({ find: jest.fn(() => Promise.resolve(subRecord)) }));
};

const flush = () => act(() => Promise.resolve());

describe('usePermissions', () => {
	beforeEach(() => jest.clearAllMocks());

	const scenarios = [
		{ name: 'user role grants the permission', userRoles: ['admin'], subRoles: [], permissionRoles: ['admin'], expected: true },
		{
			name: 'subscription role grants the permission',
			userRoles: [],
			subRoles: ['owner'],
			permissionRoles: ['owner'],
			expected: true
		},
		{
			name: "the user's roles lack the permission",
			userRoles: ['user'],
			subRoles: ['moderator'],
			permissionRoles: ['owner'],
			expected: false
		}
	];

	scenarios.forEach(scenario => {
		it(`grants ${scenario.expected} when ${scenario.name}`, async () => {
			configureRoles(scenario);

			const { result } = renderHook(() => usePermissions([PERMISSION], 'rid-1'));
			await flush();

			expect(result.current[0]).toBe(scenario.expected);
		});
	});
});

describe('usePermissions when the Room changes', () => {
	beforeEach(() => jest.clearAllMocks());

	const subRecord = (roles: string[]) => ({
		roles,
		observe: () => ({
			subscribe: (cb: (sub: any) => void) => {
				cb({ roles });
				return { unsubscribe: jest.fn() };
			}
		})
	});

	const configureRoomRoles = (rolesByRid: Record<string, string[]>) => {
		mockState = { login: { user: { roles: [] } }, permissions: { [PERMISSION]: ['owner'] } };
		mockGetState.mockReturnValue({ login: { user: { roles: [] } } });
		mockGetSubscriptionByRoomId.mockImplementation(async (rid: string) => {
			const roles = rolesByRid[rid];
			return roles ? subRecord(roles) : null;
		});
	};

	const renderPermissions = (rid?: string) =>
		renderHook(({ currentRid }: { currentRid?: string }) => usePermissions([PERMISSION], currentRid), {
			initialProps: { currentRid: rid }
		});

	it('reloads the Subscription roles when rid changes', async () => {
		configureRoomRoles({ 'rid-1': ['owner'], 'rid-2': ['user'] });

		const { result, rerender } = renderPermissions('rid-1');
		await waitFor(() => expect(result.current[0]).toBe(true));

		rerender({ currentRid: 'rid-2' });

		await waitFor(() => expect(result.current[0]).toBe(false));
		expect(mockGetSubscriptionByRoomId).toHaveBeenLastCalledWith('rid-2');
	});

	it('clears the Subscription roles when rid becomes undefined', async () => {
		configureRoomRoles({ 'rid-1': ['owner'] });

		const { result, rerender } = renderPermissions('rid-1');
		await waitFor(() => expect(result.current[0]).toBe(true));

		rerender({ currentRid: undefined });

		await waitFor(() => expect(result.current[0]).toBe(false));
	});

	it('ignores a Subscription looked up for a previous Room', async () => {
		configureRoomRoles({ 'rid-2': ['owner'] });
		let resolvePreviousRoom: (sub: ReturnType<typeof subRecord> | null) => void = () => {};
		mockGetSubscriptionByRoomId.mockImplementationOnce(
			() =>
				new Promise(resolve => {
					resolvePreviousRoom = resolve;
				})
		);

		const { result, rerender } = renderPermissions('rid-1');
		await flush();

		rerender({ currentRid: 'rid-2' });
		await waitFor(() => expect(result.current[0]).toBe(true));

		// The previous Room's lookup resolves late with roles that don't grant the permission
		await act(async () => {
			resolvePreviousRoom(subRecord(['user']));
		});

		expect(result.current[0]).toBe(true);
	});
});
