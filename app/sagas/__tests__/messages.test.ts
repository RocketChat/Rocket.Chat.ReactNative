jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: {
			get: jest.fn()
		}
	}
}));

jest.mock('~/lib/methods/helpers/goRoom', () => ({
	goRoom: jest.fn()
}));

jest.mock('~/lib/hooks/useMasterDetail', () => ({
	getIsMasterDetail: jest.fn(() => false)
}));

jest.mock('~/lib/methods/createDirectMessage', () => ({
	createDirectMessage: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

import { applyMiddleware, createStore } from 'redux';
import createSagaMiddleware from 'redux-saga';

import { replyBroadcast } from '~/actions/messages';
import reducers from '~/reducers';
import messagesRoot from '../messages';
import database from '~/lib/database';
import { goRoom } from '~/lib/methods/helpers/goRoom';
import { getIsMasterDetail } from '~/lib/hooks/useMasterDetail';
import { createDirectMessage } from '~/lib/methods/createDirectMessage';
import log from '~/lib/methods/helpers/log';

async function flushSagaMicrotasks(): Promise<void> {
	await Promise.resolve();
	await Promise.resolve();
}

function setupStore() {
	const sagaMiddleware = createSagaMiddleware();
	const store = createStore(reducers, applyMiddleware(sagaMiddleware));
	sagaMiddleware.run(messagesRoot);
	return store;
}

const sampleMessage = {
	id: 'msg-123',
	u: { username: 'john.doe' }
} as any;

describe('messages saga — replyBroadcast', () => {
	const mockFetch = jest.fn();
	const mockQuery = jest.fn(() => ({ fetch: mockFetch }));

	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(getIsMasterDetail).mockReturnValue(false);
		(database.active.get as jest.Mock).mockReturnValue({ query: mockQuery });
	});

	it('navigates directly to existing DM subscription when found in database', async () => {
		const existingSub = { rid: 'room-existing', name: 'john.doe' };
		mockFetch.mockResolvedValueOnce([existingSub]);
		jest.mocked(getIsMasterDetail).mockReturnValue(true);

		const store = setupStore();
		store.dispatch(replyBroadcast(sampleMessage));
		await flushSagaMicrotasks();

		expect(database.active.get).toHaveBeenCalledWith('subscriptions');
		expect(createDirectMessage).not.toHaveBeenCalled();
		expect(goRoom).toHaveBeenCalledTimes(1);
		expect(goRoom).toHaveBeenCalledWith({
			item: existingSub,
			isMasterDetail: true,
			messageId: 'msg-123'
		});
	});

	it('creates a direct message and navigates to the new room when no subscription exists', async () => {
		mockFetch.mockResolvedValueOnce([]);
		const createdRoom = { rid: 'room-new', name: 'john.doe' };
		jest.mocked(createDirectMessage).mockResolvedValueOnce({
			success: true,
			room: createdRoom
		} as any);

		const store = setupStore();
		store.dispatch(replyBroadcast(sampleMessage));
		await flushSagaMicrotasks();

		expect(createDirectMessage).toHaveBeenCalledWith('john.doe');
		expect(goRoom).toHaveBeenCalledTimes(1);
		expect(goRoom).toHaveBeenCalledWith({
			item: createdRoom,
			isMasterDetail: false,
			messageId: 'msg-123'
		});
	});

	it('does not navigate when creating direct message returns success: false', async () => {
		mockFetch.mockResolvedValueOnce([]);
		jest.mocked(createDirectMessage).mockResolvedValueOnce({
			success: false
		} as any);

		const store = setupStore();
		store.dispatch(replyBroadcast(sampleMessage));
		await flushSagaMicrotasks();

		expect(createDirectMessage).toHaveBeenCalledWith('john.doe');
		expect(goRoom).not.toHaveBeenCalled();
	});

	it('logs errors thrown during database lookup or DM creation', async () => {
		const dbError = new Error('WatermelonDB query failed');
		mockFetch.mockRejectedValueOnce(dbError);

		const store = setupStore();
		store.dispatch(replyBroadcast(sampleMessage));
		await flushSagaMicrotasks();

		expect(log).toHaveBeenCalledWith(dbError);
		expect(goRoom).not.toHaveBeenCalled();
	});
});
