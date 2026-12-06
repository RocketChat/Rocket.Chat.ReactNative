jest.mock('@nozbe/watermelondb/RawRecord', () => ({
	sanitizedRaw: jest.fn((raw: Record<string, any>) => raw)
}));

jest.mock('~/lib/database', () => {
	const create = jest.fn(async (cb: (record: Record<string, any>) => void) => {
		const record: Record<string, any> = {};
		cb(record);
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
	createChannel: jest.fn(),
	addRoomsToTeam: jest.fn()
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

describe('createChannel saga', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('dispatches failure when createGroupChat returns success: false', async () => {
		jest.mocked(createGroupChat).mockResolvedValueOnce({ success: false } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ group: true, category: 'cat-1' } as any));
		await flushSagaMicrotasks();

		expect(database.active.write).not.toHaveBeenCalled();
		expect(assignRoomToCategory).not.toHaveBeenCalled();
		expect(goRoom).not.toHaveBeenCalled();
		expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(false);
		expect(actions.some(a => a.type === CREATE_CHANNEL.FAILURE)).toBe(true);
	});

	it('dispatches failure when createGroupChat returns without room._id', async () => {
		jest.mocked(createGroupChat).mockResolvedValueOnce({ success: true, room: {} } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ group: true } as any));
		await flushSagaMicrotasks();

		expect(database.active.write).not.toHaveBeenCalled();
		expect(assignRoomToCategory).not.toHaveBeenCalled();
		expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(false);
		expect(actions.some(a => a.type === CREATE_CHANNEL.FAILURE)).toBe(true);
	});

	it('persists group chat, assigns category, and navigates on valid room._id', async () => {
		jest.mocked(createGroupChat).mockResolvedValueOnce({
			success: true,
			room: { _id: 'group-1', t: 'd' }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ group: true, category: 'cat-1' } as any));
		await flushSagaMicrotasks();

		expect(database.active.write).toHaveBeenCalledTimes(1);
		expect(assignRoomToCategory).toHaveBeenCalledWith('group-1', 'cat-1');
		expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(true);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('dispatches failure when createChannel returns without channel or group id', async () => {
		jest.mocked(createChannel).mockResolvedValueOnce({ success: true } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ name: 'general', type: false } as any));
		await flushSagaMicrotasks();

		expect(database.active.write).not.toHaveBeenCalled();
		expect(assignRoomToCategory).not.toHaveBeenCalled();
		expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(false);
		expect(actions.some(a => a.type === CREATE_CHANNEL.FAILURE)).toBe(true);
	});

	it('creates channel, encrypts when enabled, and navigates on valid response', async () => {
		jest.mocked(createChannel).mockResolvedValueOnce({
			channel: { _id: 'chan-1', name: 'secret', t: 'p' }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ name: 'secret', type: true, encrypted: true, category: 'cat-2' } as any));
		await flushSagaMicrotasks();

		expect(database.active.write).toHaveBeenCalledTimes(1);
		expect(Encryption.encryptSubscription).toHaveBeenCalledWith('chan-1');
		expect(assignRoomToCategory).toHaveBeenCalledWith('chan-1', 'cat-2');
		expect(actions.some(a => a.type === CREATE_CHANNEL.SUCCESS)).toBe(true);
		expect(goRoom).toHaveBeenCalledTimes(1);
	});

	it('dispatches failure with isTeam when createTeam returns without roomId', async () => {
		jest.mocked(createTeam).mockResolvedValueOnce({ team: {} } as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ isTeam: true, name: 'eng', type: true } as any));
		await flushSagaMicrotasks();

		expect(database.active.write).not.toHaveBeenCalled();
		expect(assignRoomToCategory).not.toHaveBeenCalled();
		const failureAction = actions.find(a => a.type === CREATE_CHANNEL.FAILURE);
		expect(failureAction).toBeDefined();
		expect(failureAction.isTeam).toBe(true);
	});

	it('creates team and maps type to p/c on valid roomId', async () => {
		jest.mocked(createTeam).mockResolvedValueOnce({
			team: { roomId: 'team-1', name: 'eng', type: 1 }
		} as any);
		const { store, actions } = setupStore();

		store.dispatch(createChannelRequest({ isTeam: true, name: 'eng', type: true } as any));
		await flushSagaMicrotasks();

		expect(database.active.write).toHaveBeenCalledTimes(1);
		expect(assignRoomToCategory).toHaveBeenCalledWith('team-1', undefined);
		const successAction = actions.find(a => a.type === CREATE_CHANNEL.SUCCESS);
		expect(successAction?.data).toMatchObject({ rid: 'team-1', t: 'p' });
		expect(goRoom).toHaveBeenCalledTimes(1);
	});
});
