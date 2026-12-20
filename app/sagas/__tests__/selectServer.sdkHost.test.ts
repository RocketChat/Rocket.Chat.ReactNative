jest.unmock('@rocket.chat/sdk');

const mockConnections: MockConnection[] = [];

jest.mock('universal-websocket-client', () =>
	jest.fn().mockImplementation(() => {
		const sdkIntegration = jest.requireActual<typeof SdkIntegration>('~/lib/testUtils/sdkIntegration');
		return new sdkIntegration.MockConnection(mockConnections);
	})
);

jest.mock('~/lib/methods/helpers/sslPinning', () => ({
	applyServerCertificate: jest.fn(() => Promise.resolve())
}));

jest.mock('~/lib/services/connect', () => ({
	connect: jest.fn(() => Promise.resolve()),
	disconnect: jest.fn(),
	getLoginServices: jest.fn(),
	getWebsocketInfo: jest.fn(() => Promise.resolve({ success: true }))
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	...jest.requireActual('~/lib/methods/helpers/log'),
	__esModule: true,
	default: jest.fn(),
	logServerVersion: jest.fn()
}));

jest.mock('~/lib/services/twoFactor/twoFactor', () => ({
	twoFactor: jest.fn()
}));

jest.mock('~/lib/database/services/LoggedUser', () => ({
	getLoggedUserById: jest.fn(() => Promise.resolve(null))
}));

import selectServerRoot from '../selectServer';
import { selectServerRequest } from '~/actions/server';
import { loginRequest, loginSuccess, logout, setUser } from '~/actions/login';
import { connectSuccess } from '~/actions/connect';
import { getLoggedUserById } from '~/lib/database/services/LoggedUser';
import { APP, LOGIN, SERVER } from '~/actions/actionsTypes';
import { RootEnum } from '~/definitions/redux/TRootEnum';
import sdk from '~/lib/services/sdk';
import { connect } from '~/lib/services/connect';
import { applyServerCertificate } from '~/lib/methods/helpers/sslPinning';
import UserPreferences from '~/lib/methods/userPreferences';
import { getServerUserIdKey, getUserTokenKey } from '~/lib/constants/keys';
import type { MockConnection } from '~/lib/testUtils/sdkIntegration';
import type * as SdkIntegration from '~/lib/testUtils/sdkIntegration';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';

const HOST = 'https://open.rocket.chat';
const USER_ID = 'user-id';

const storeSession = () => {
	UserPreferences.setString(getServerUserIdKey(HOST), USER_ID);
	UserPreferences.setString(getUserTokenKey(HOST, USER_ID), 'token');
};

const clearSession = () => {
	UserPreferences.removeItem(getServerUserIdKey(HOST));
	UserPreferences.removeItem(getUserTokenKey(HOST, USER_ID));
};

describe('selectServer saga — redundant select for the live SDK host', () => {
	beforeEach(() => {
		mockConnections.length = 0;
	});

	afterEach(() => {
		cancelSagaTasks();
		sdk.disconnect();
		clearSession();
	});

	it('reads the live host off the real SDK client and cancels the select without reconnecting', async () => {
		storeSession();
		sdk.initialize(HOST);
		expect(sdk.host).toBe(HOST);

		const { store, dispatchedActions } = createRecordingStore(selectServerRoot);

		store.dispatch(selectServerRequest(HOST, '7.0.0', false));
		await flushSagaMicrotasks();

		const insideIndex = dispatchedActions.findIndex(action => action.type === APP.START && action.root === RootEnum.ROOT_INSIDE);
		const cancelIndex = dispatchedActions.findIndex(action => action.type === SERVER.SELECT_CANCEL);

		expect(insideIndex).toBeGreaterThanOrEqual(0);
		expect(cancelIndex).toBeGreaterThan(insideIndex);
		expect(connect).not.toHaveBeenCalled();
	});

	describe('after a re-init cleared the logged-in user', () => {
		const TOKEN = 'token';

		const selectLiveHost = async (prepare?: (store: ReturnType<typeof createRecordingStore>['store']) => void) => {
			storeSession();
			sdk.initialize(HOST);
			const recording = createRecordingStore(selectServerRoot);
			recording.store.dispatch(connectSuccess());
			prepare?.(recording.store);
			recording.store.dispatch(selectServerRequest(HOST, '7.0.0', false));
			await flushSagaMicrotasks();
			return recording;
		};

		const loginRequests = (actions: { type: string }[]) => actions.filter(action => action.type === LOGIN.REQUEST);

		it('restores the stored user and resumes login on the connected socket', async () => {
			jest.mocked(getLoggedUserById).mockResolvedValueOnce({ id: USER_ID, username: 'the-user' } as never);

			const { store, dispatchedActions } = await selectLiveHost();

			expect(store.getState().login.user).toMatchObject({ id: USER_ID, token: TOKEN, username: 'the-user' });
			expect(dispatchedActions).toContainEqual(loginRequest({ resume: TOKEN }, false));
			expect(connect).not.toHaveBeenCalled();
		});

		it('keeps the user id and token when the stored user record is missing', async () => {
			const { store } = await selectLiveHost();

			expect(store.getState().login.user).toEqual({ id: USER_ID, token: TOKEN });
		});

		it('still restores the user when reading the stored user record fails', async () => {
			jest.mocked(getLoggedUserById).mockRejectedValueOnce(new Error('database unavailable'));

			const { store } = await selectLiveHost();

			expect(store.getState().login.user).toEqual({ id: USER_ID, token: TOKEN });
		});

		it('waits for the connect listener instead of logging in when the socket is not connected yet', async () => {
			storeSession();
			sdk.initialize(HOST);
			const { store, dispatchedActions } = createRecordingStore(selectServerRoot);

			store.dispatch(selectServerRequest(HOST, '7.0.0', false));
			await flushSagaMicrotasks();

			expect(store.getState().login.user).toEqual({ id: USER_ID, token: TOKEN });
			expect(loginRequests(dispatchedActions)).toHaveLength(0);
		});

		it('does not send a second login while one is already in flight', async () => {
			const { dispatchedActions } = await selectLiveHost(store => store.dispatch(loginRequest({ resume: TOKEN }, false)));

			expect(loginRequests(dispatchedActions)).toHaveLength(1);
		});

		const selectWhileRecordIsBeingRead = async () => {
			let finishLookup: (record: unknown) => void = () => {};
			jest.mocked(getLoggedUserById).mockImplementationOnce(
				() =>
					new Promise(resolve => {
						finishLookup = resolve;
					}) as never
			);
			storeSession();
			sdk.initialize(HOST);
			const recording = createRecordingStore(selectServerRoot);
			recording.store.dispatch(connectSuccess());
			recording.store.dispatch(selectServerRequest(HOST, '7.0.0', false));
			await flushSagaMicrotasks();
			return { ...recording, finishLookup };
		};

		it('keeps the profile of a login that finished while the stored record was being read', async () => {
			const { store, dispatchedActions, finishLookup } = await selectWhileRecordIsBeingRead();
			dispatchedActions.length = 0;

			store.dispatch(loginSuccess({ id: USER_ID, token: 'fresh-token', username: 'fresh' } as never));
			finishLookup({ id: USER_ID, username: 'stale' });
			await flushSagaMicrotasks();

			expect(store.getState().login.user).toMatchObject({ token: 'fresh-token', username: 'fresh' });
			expect(loginRequests(dispatchedActions)).toHaveLength(0);
		});

		it('does not restore the user when a logout happened while the stored record was being read', async () => {
			const { store, dispatchedActions, finishLookup } = await selectWhileRecordIsBeingRead();
			dispatchedActions.length = 0;

			store.dispatch(logout());
			finishLookup({ id: USER_ID, username: 'stale' });
			await flushSagaMicrotasks();

			expect(store.getState().login.user).toEqual({});
			expect(loginRequests(dispatchedActions)).toHaveLength(0);
		});

		it('does not reopen the workspace screen when a logout happened while the stored record was being read', async () => {
			const { store, dispatchedActions, finishLookup } = await selectWhileRecordIsBeingRead();
			dispatchedActions.length = 0;

			store.dispatch(logout());
			finishLookup({ id: USER_ID, username: 'stale' });
			await flushSagaMicrotasks();

			const startedInside = dispatchedActions.some(action => action.type === APP.START && action.root === RootEnum.ROOT_INSIDE);
			expect(startedInside).toBe(false);
			expect(dispatchedActions.map(action => action.type)).toContain(SERVER.SELECT_CANCEL);
			expect(store.getState().server.connecting).toBe(false);
		});

		it('does not restore the user when a logout arrived before the stored session was read', async () => {
			let finishCertificate: () => void = () => {};
			jest.mocked(applyServerCertificate).mockImplementationOnce(
				() =>
					new Promise<void>(resolve => {
						finishCertificate = resolve;
					})
			);
			storeSession();
			sdk.initialize(HOST);
			const { store, dispatchedActions } = createRecordingStore(selectServerRoot);
			store.dispatch(connectSuccess());
			store.dispatch(selectServerRequest(HOST, '7.0.0', false));
			await flushSagaMicrotasks();
			dispatchedActions.length = 0;

			store.dispatch(logout());
			finishCertificate();
			await flushSagaMicrotasks();

			const startedInside = dispatchedActions.some(action => action.type === APP.START && action.root === RootEnum.ROOT_INSIDE);
			expect(store.getState().login.user).toEqual({});
			expect(loginRequests(dispatchedActions)).toHaveLength(0);
			expect(startedInside).toBe(false);
			expect(dispatchedActions.map(action => action.type)).toContain(SERVER.SELECT_CANCEL);
		});

		it('leaves a user that is still in Redux untouched and sends no login', async () => {
			const { store, dispatchedActions } = await selectLiveHost(store => {
				store.dispatch(setUser({ id: USER_ID, token: 'live-token', username: 'kept' } as never));
				store.dispatch(loginSuccess({ id: USER_ID, token: 'live-token', username: 'kept' } as never));
			});

			expect(store.getState().login.user).toMatchObject({ token: 'live-token', username: 'kept' });
			expect(loginRequests(dispatchedActions)).toHaveLength(0);
		});
	});
});
