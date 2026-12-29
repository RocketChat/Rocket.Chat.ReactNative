const mockCreatedRecords: Record<string, any>[] = [];

jest.mock('@nozbe/watermelondb/RawRecord', () => ({
	sanitizedRaw: jest.fn((raw: Record<string, any>) => raw)
}));

jest.mock('~/lib/database', () => {
	const create = jest.fn(async (cb: (record: Record<string, any>) => void) => {
		const record: Record<string, any> = {};
		cb(record);
		mockCreatedRecords.push(record);
		return record;
	});
	const get = jest.fn(() => ({
		schema: {},
		create
	}));
	const write = jest.fn(async (cb: () => Promise<void>) => {
		await cb();
	});
	return {
		__esModule: true,
		default: {
			active: { get, write }
		}
	};
});

jest.mock('~/lib/services/restApi', () => ({
	createTeam: jest.fn(),
	createGroupChat: jest.fn(),
	createChannel: jest.fn()
}));

jest.mock('~/lib/methods/helpers/info', () => ({
	showErrorAlert: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	events: {
		CT_CREATE: 'CT_CREATE',
		CR_CREATE: 'CR_CREATE',
		CR_CREATE_F: 'CR_CREATE_F',
		SELECTED_USERS_CREATE_GROUP: 'SELECTED_USERS_CREATE_GROUP',
		SELECTED_USERS_CREATE_GROUP_F: 'SELECTED_USERS_CREATE_GROUP_F'
	},
	logEvent: jest.fn()
}));

jest.mock('~/lib/methods/helpers/goRoom', () => ({
	goRoom: jest.fn()
}));

jest.mock('~/lib/hooks/useMasterDetail', () => ({
	getIsMasterDetail: jest.fn(() => false)
}));

jest.mock('~/lib/methods/assignRoomToCategory', () => ({
	assignRoomToCategory: jest.fn(() => Promise.resolve())
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: {
		encryptSubscription: jest.fn()
	}
}));

import { applyMiddleware, createStore } from 'redux';
import createSagaMiddleware from 'redux-saga';

import { CREATE_CHANNEL } from '~/actions/actionsTypes';
import { createChannelRequest } from '~/actions/createChannel';
import { loginSuccess } from '~/actions/login';
import reducers from '~/reducers';
import createChannelRoot from '../createChannel';
import database from '~/lib/database';
import { createChannel, createGroupChat, createTeam } from '~/lib/services/restApi';
import { assignRoomToCategory } from '~/lib/methods/assignRoomToCategory';
import { goRoom } from '~/lib/methods/helpers/goRoom';
import { Encryption } from '~/lib/encryption';

async function flushSagaMicrotasks(): Promise<void> {
	for (let i = 0; i < 6; i += 1) {
		await Promise.resolve();
	}
}

function setupStore() {
	const sagaMiddleware = createSagaMiddleware();
	const actions: any[] = [];
	const recordMiddleware = () => (next: any) => (action: any) => {
		actions.push(action);
		return next(action);
	};
	const store = createStore(reducers, applyMiddleware(recordMiddleware, sagaMiddleware));
	sagaMiddleware.run(createChannelRoot);
	store.dispatch(loginSuccess({ id: 'user-1', token: 'token-abc' } as any));
	return { store, actions };
}

function expectPersistedSubscription(expected: Record<string, any>) {
	expect(database.active.write).toHaveBeenCalledTimes(1);
	expect(mockCreatedRecords).toHaveLength(1);
	expect(mockCreatedRecords[0]).toMatchObject(expected);
}

function expectMissingRoomFailure(actions: any[], isTeam?: boolean) {
	expect(database.active.write).not.toHaveBeenCalled();
	expect(mockCreatedRecords).toHaveLength(0);
	expect(assignRoomToCategory).not.toHaveBeenCalled();
	expect(goRoom).not.toHaveBeenCalled();
	expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(false);
	const failureAction = actions.find(a => a.type === CREATE_CHANNEL.FAILURE);
	expect(failureAction).toBeDefined();
	expect(failureAction.err).toBeInstanceOf(Error);
	expect(failureAction.err.message).toBe('The server did not return the created room');
	if (isTeam !== undefined) {
		expect(failureAction.isTeam).toBe(isTeam);
	}
}

describe('createChannel saga', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockCreatedRecords.length = 0;
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.clearAllTimers();
		jest.useRealTimers();
	});

	it('dispatches failure when createGroupChat returns success: false', async () => {
		jest.mocked(createGroupChat).mockResolvedValueOnce({ success: false } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ group: true, category: 'cat-1' } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions);
	});

	it('dispatches failure when createGroupChat returns without room._id', async () => {
		jest.mocked(createGroupChat).mockResolvedValueOnce({ success: true, room: {} } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ group: true } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions);
	});

	it('persists group chat, assigns category, and navigates on valid room._id', async () => {
		jest.mocked(createGroupChat).mockResolvedValueOnce({
			success: true,
			room: { _id: 'group-1', t: 'd' }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ group: true, category: 'cat-1' } as any));
		await flushSagaMicrotasks();

		expectPersistedSubscription({ _raw: { id: 'group-1' }, _id: 'group-1', rid: 'group-1', t: 'd' });
		expect(assignRoomToCategory).toHaveBeenCalledWith('group-1', 'cat-1');
		expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(true);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('preserves room._id when group response contains rid: undefined', async () => {
		jest.mocked(createGroupChat).mockResolvedValueOnce({
			success: true,
			room: { _id: 'group-1', rid: undefined, t: 'd' }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ group: true, category: 'cat-1' } as any));
		await flushSagaMicrotasks();

		expectPersistedSubscription({ _raw: { id: 'group-1' }, _id: 'group-1', rid: 'group-1', t: 'd' });
		expect(assignRoomToCategory).toHaveBeenCalledWith('group-1', 'cat-1');
		const successAction = actions.find(a => a.type === CREATE_CHANNEL.SUCCESS);
		expect(successAction?.data).toMatchObject({ rid: 'group-1', t: 'd' });
	});

	it('dispatches failure when createChannel returns without channel or group id', async () => {
		jest.mocked(createChannel).mockResolvedValueOnce({ success: true } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ name: 'general', type: false } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions);
	});

	it('dispatches failure when createChannel returns success: false even with a channel id', async () => {
		jest.mocked(createChannel).mockResolvedValueOnce({
			success: false,
			channel: { _id: 'stale-chan', name: 'general', t: 'c' }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ name: 'general', type: false } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions);
	});

	it('dispatches failure when createChannel returns a whitespace-only room id', async () => {
		jest.mocked(createChannel).mockResolvedValueOnce({
			success: true,
			channel: { _id: '   ', name: 'blank', t: 'c' }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ name: 'blank', type: false } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions);
	});

	it('creates channel, encrypts when enabled, and preserves _id over rid: undefined', async () => {
		jest.mocked(createChannel).mockResolvedValueOnce({
			success: true,
			channel: { _id: 'chan-1', rid: undefined, name: 'secret', t: 'p' }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ name: 'secret', type: true, encrypted: true, category: 'cat-2' } as any));
		await flushSagaMicrotasks();

		expectPersistedSubscription({ _raw: { id: 'chan-1' }, _id: 'chan-1', rid: 'chan-1', name: 'secret', t: 'p' });
		expect(Encryption.encryptSubscription).toHaveBeenCalledWith('chan-1');
		expect(assignRoomToCategory).toHaveBeenCalledWith('chan-1', 'cat-2');
		expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(true);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('dispatches failure with isTeam when createTeam returns success: false', async () => {
		jest.mocked(createTeam).mockResolvedValueOnce({ success: false } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ isTeam: true, name: 'eng', type: true } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions, true);
	});

	it('dispatches failure with isTeam when createTeam omits team payload', async () => {
		jest.mocked(createTeam).mockResolvedValueOnce({ success: true } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ isTeam: true, name: 'eng', type: true } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions, true);
	});

	it('dispatches failure with isTeam when createTeam returns without roomId', async () => {
		jest.mocked(createTeam).mockResolvedValueOnce({ success: true, team: {} } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ isTeam: true, name: 'eng', type: true } as any));
		await flushSagaMicrotasks();

		expectMissingRoomFailure(actions, true);
	});

	it('creates private team, preserves roomId over rid: undefined, and maps type to p', async () => {
		jest.mocked(createTeam).mockResolvedValueOnce({
			success: true,
			team: { roomId: 'team-1', rid: undefined, name: 'eng', type: 1 }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ isTeam: true, name: 'eng', type: true } as any));
		await flushSagaMicrotasks();

		expectPersistedSubscription({ _raw: { id: 'team-1' }, roomId: 'team-1', rid: 'team-1', name: 'eng', t: 'p' });
		expect(assignRoomToCategory).toHaveBeenCalledWith('team-1', undefined);
		const successAction = actions.find(a => a.type === CREATE_CHANNEL.SUCCESS);
		expect(successAction?.data).toMatchObject({ rid: 'team-1', t: 'p' });
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('creates public team and maps type to c on valid roomId', async () => {
		jest.mocked(createTeam).mockResolvedValueOnce({
			success: true,
			team: { roomId: 'team-2', name: 'pub', type: 0 }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ isTeam: true, name: 'pub', type: false } as any));
		await flushSagaMicrotasks();

		expectPersistedSubscription({ _raw: { id: 'team-2' }, roomId: 'team-2', rid: 'team-2', name: 'pub', t: 'c' });
		expect(assignRoomToCategory).toHaveBeenCalledWith('team-2', undefined);
		const successAction = actions.find(a => a.type === CREATE_CHANNEL.SUCCESS);
		expect(successAction?.data).toMatchObject({ rid: 'team-2', t: 'c' });
		expect(goRoom).toHaveBeenCalledTimes(1);
	});
});
