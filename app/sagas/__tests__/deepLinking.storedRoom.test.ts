jest.mock('~/lib/methods/userPreferences', () => ({ __esModule: true, default: { getString: jest.fn() } }));
jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: { get: jest.fn() } } }));
jest.mock('~/lib/database/services/Server', () => ({ getServerById: jest.fn() }));
jest.mock('~/lib/database/services/Subscription', () => ({ getSubscriptionByRoomId: jest.fn() }));
jest.mock('~/lib/hooks/useMasterDetail', () => ({ getIsMasterDetail: jest.fn(() => false) }));
jest.mock('~/lib/methods/canOpenRoom', () => ({ canOpenRoom: jest.fn() }));
jest.mock('~/lib/methods/getServerInfo', () => ({ getServerInfo: jest.fn() }));
jest.mock('~/lib/methods/helpers/goRoom', () => ({ goRoom: jest.fn(), navigateToRoom: jest.fn() }));
jest.mock('~/lib/methods/helpers/getUidDirectMessage', () => ({ getUidDirectMessage: jest.fn(() => null) }));
jest.mock('~/lib/methods/helpers/localAuthentication', () => ({
	localAuthenticate: jest.fn(),
	logUnlessUserCanceled: jest.fn(),
	UserCanceledError: class UserCanceledError extends Error {}
}));
jest.mock('~/lib/methods/helpers/normalizeDeepLinkingServerHost', () => ({
	normalizeDeepLinkingServerHost: jest.fn((host: string) => host)
}));
jest.mock('~/lib/methods/videoConf', () => ({ videoConfJoin: jest.fn() }));
jest.mock('~/lib/navigation/appNavigation', () => ({
	__esModule: true,
	default: {},
	waitForNavigationReady: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/services/connect', () => ({ loginOAuthOrSso: jest.fn() }));
jest.mock('~/lib/services/restApi', () => ({ notifyUser: jest.fn() }));
jest.mock('~/lib/services/sdk', () => ({ __esModule: true, default: { host: null } }));
jest.mock('~/lib/services/voip/resetVoipState', () => ({ resetVoipState: jest.fn() }));

import { appStart } from '~/actions/app';
import { deepLinkingClickCallPush, deepLinkingOpen } from '~/actions/deepLinking';
import { loginSuccess, logout } from '~/actions/login';
import { APP, SERVER } from '~/actions/actionsTypes';
import { RootEnum } from '~/definitions/redux/TRootEnum';
import database from '~/lib/database';
import { CURRENT_SERVER, getServerUserIdKey } from '~/lib/constants/keys';
import { getServerById } from '~/lib/database/services/Server';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { getIsMasterDetail } from '~/lib/hooks/useMasterDetail';
import { canOpenRoom } from '~/lib/methods/canOpenRoom';
import { goRoom, navigateToRoom } from '~/lib/methods/helpers/goRoom';
import { localAuthenticate, UserCanceledError } from '~/lib/methods/helpers/localAuthentication';
import UserPreferences from '~/lib/methods/userPreferences';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';
import deepLinkingRoot from '../deepLinking';

const HOST = 'https://open.rocket.chat';
const OTHER_HOST = 'https://other.rocket.chat';
const PUSH = { host: HOST, rid: 'room-1', messageId: 'message-1', path: 'channel/general' };

const supportedUntil = (expiration: string) => ({
	timestamp: '2099-01-01T00:00:00.000Z',
	versions: [{ version: '8.0.0', expiration }]
});
const SUPPORTED = supportedUntil('2099-01-01T00:00:00.000Z');
const EXPIRED = supportedUntil('2020-01-01T00:00:00.000Z');

const storeRooms = (rooms: Record<string, object>) =>
	jest.mocked(getSubscriptionByRoomId).mockImplementation(async rid => (rooms[rid] as any) ?? null);

const openLink = async (params: object) => {
	const recording = createRecordingStore(deepLinkingRoot);
	recording.store.dispatch(deepLinkingOpen(params as any));
	await flushSagaMicrotasks();
	return recording;
};

const connectToWorkspace = async ({ store }: ReturnType<typeof createRecordingStore>) => {
	store.dispatch(appStart({ root: RootEnum.ROOT_INSIDE }));
	await flushSagaMicrotasks();
};

const logIn = async ({ store }: ReturnType<typeof createRecordingStore>) => {
	store.dispatch(loginSuccess({ id: 'user-1', token: 'token' } as any));
	await flushSagaMicrotasks();
};

const openedRooms = () => jest.mocked(goRoom).mock.calls.map(([{ item }]) => item.rid);

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(UserPreferences.getString).mockImplementation(key => {
		if (key === CURRENT_SERVER) return HOST;
		return [getServerUserIdKey(HOST), getServerUserIdKey(OTHER_HOST)].includes(key) ? 'user-1' : null;
	});
	jest.mocked(getServerById).mockResolvedValue({ id: HOST, version: '8.0.0', supportedVersions: SUPPORTED } as any);
	jest.mocked(localAuthenticate).mockResolvedValue(undefined);
	jest.mocked(canOpenRoom).mockImplementation(async ({ rid }) => ({ rid: rid ?? 'resolved-by-server', t: 'c' }) as any);
	storeRooms({ 'room-1': { rid: 'room-1', t: 'c' }, 'room-2': { rid: 'room-2', t: 'c' } });
});

afterEach(cancelSagaTasks);

describe('deep link to a stored room of the current workspace', () => {
	it('opens the room before the login, with the message to jump to', async () => {
		const recording = await openLink(PUSH);
		expect(goRoom).not.toHaveBeenCalled();

		await connectToWorkspace(recording);

		expect(goRoom).toHaveBeenCalledTimes(1);
		expect(goRoom).toHaveBeenCalledWith(
			expect.objectContaining({ item: expect.objectContaining({ rid: 'room-1' }), jumpToMessageId: 'message-1' })
		);
	});

	it('opens the thread of a thread link before the login', async () => {
		const recording = await openLink({ ...PUSH, messageId: undefined, path: 'channel/general/thread/thread-1' });
		await connectToWorkspace(recording);

		expect(goRoom).toHaveBeenCalledWith(expect.objectContaining({ jumpToThreadId: 'thread-1' }));
	});

	it('opens the room beside the rooms list on a tablet', async () => {
		jest.mocked(getIsMasterDetail).mockReturnValueOnce(true);
		const recording = await openLink(PUSH);
		await connectToWorkspace(recording);

		expect(goRoom).toHaveBeenCalledWith(expect.objectContaining({ isMasterDetail: true }));
	});

	it('does not navigate again when the login arrives later', async () => {
		const recording = await openLink(PUSH);
		await connectToWorkspace(recording);
		await logIn(recording);

		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('leaves the root to the logout when the session turns out to be revoked', async () => {
		const recording = await openLink(PUSH);
		await connectToWorkspace(recording);
		const startsBeforeLogout = recording.dispatchedActions.filter(({ type }) => type === APP.START).length;

		recording.store.dispatch(logout(true, 'Token_expired'));
		await flushSagaMicrotasks();

		expect(recording.dispatchedActions.filter(({ type }) => type === APP.START)).toHaveLength(startsBeforeLogout);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('opens only the second room when another notification is tapped while the first one waits', async () => {
		const recording = await openLink(PUSH);
		recording.store.dispatch(deepLinkingOpen({ ...PUSH, rid: 'room-2' } as any));
		await flushSagaMicrotasks();
		await connectToWorkspace(recording);
		await logIn(recording);

		expect(openedRooms()).toEqual(['room-2']);
	});

	it('opens the second room when it is tapped after the first one opened and before the login', async () => {
		const recording = await openLink(PUSH);
		await connectToWorkspace(recording);
		recording.store.dispatch(deepLinkingOpen({ ...PUSH, rid: 'room-2' } as any));
		await flushSagaMicrotasks();
		await connectToWorkspace(recording);

		expect(openedRooms()).toEqual(['room-1', 'room-2']);
	});

	it('neither connects nor opens the room while the screen is locked', async () => {
		let unlock!: () => void;
		jest.mocked(localAuthenticate).mockReturnValue(
			new Promise<void>(resolve => {
				unlock = resolve;
			})
		);
		const recording = await openLink(PUSH);
		await connectToWorkspace(recording);

		expect(goRoom).not.toHaveBeenCalled();
		expect(recording.dispatchedActions.some(({ type }) => type === SERVER.SELECT_REQUEST)).toBe(false);

		unlock();
		await flushSagaMicrotasks();
		await connectToWorkspace(recording);

		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('drops the link and starts the app when the unlock is canceled', async () => {
		jest.mocked(localAuthenticate).mockRejectedValue(new UserCanceledError());
		const recording = await openLink(PUSH);

		expect(recording.dispatchedActions.some(({ type }) => type === APP.INIT)).toBe(true);
		await connectToWorkspace(recording);
		expect(goRoom).not.toHaveBeenCalled();
	});
});

describe('deep link that still waits for the login', () => {
	it.each([
		['a room that is not stored', { ...PUSH, rid: 'unknown' }],
		['a link with only a path', { host: HOST, path: 'channel/general' }],
		['a link with a login token', { ...PUSH, token: 'token' }],
		['a failed VoIP accept', { ...PUSH, voipAcceptFailed: true }]
	])('%s', async (_label, params) => {
		const recording = await openLink(params);
		await connectToWorkspace(recording);
		expect(canOpenRoom).not.toHaveBeenCalled();

		await logIn(recording);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it.each([
		['an encrypted room, whose messages need the keys', { encrypted: true }],
		['an invitation, which only the server can accept', { status: 'INVITED', inviter: { _id: 'user-2' } }]
	])('%s', async (_label, fields) => {
		storeRooms({ 'room-1': { rid: 'room-1', t: 'c', ...fields } });
		const recording = await openLink(PUSH);
		await connectToWorkspace(recording);
		expect(goRoom).not.toHaveBeenCalled();

		await logIn(recording);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('a workspace with an expired version', async () => {
		jest.mocked(getServerById).mockResolvedValue({ id: HOST, version: '8.0.0', supportedVersions: EXPIRED } as any);
		const recording = await openLink(PUSH);
		await connectToWorkspace(recording);

		expect(goRoom).not.toHaveBeenCalled();
	});

	it('another workspace', async () => {
		const recording = await openLink({ ...PUSH, host: OTHER_HOST });
		await connectToWorkspace(recording);
		expect(goRoom).not.toHaveBeenCalled();

		await logIn(recording);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('a video conference push', async () => {
		jest.mocked(database.active.get).mockReturnValue({ find: async () => ({ rid: 'room-1', t: 'c' }) } as any);
		const recording = createRecordingStore(deepLinkingRoot);
		recording.store.dispatch(deepLinkingClickCallPush({ host: HOST, rid: 'room-1' } as any));
		await flushSagaMicrotasks();
		await connectToWorkspace(recording);
		expect(navigateToRoom).not.toHaveBeenCalled();

		await logIn(recording);
		expect(navigateToRoom).toHaveBeenCalledTimes(1);
	});

	it('a login that lands before the inside root is shown', async () => {
		const recording = await openLink({ ...PUSH, rid: 'unknown' });
		await logIn(recording);

		expect(goRoom).toHaveBeenCalledTimes(1);
	});
});
