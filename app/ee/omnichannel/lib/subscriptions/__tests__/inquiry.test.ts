import { INQUIRY } from '~/actions/actionsTypes';
import { type IOmnichannelRoom } from '~/definitions/IRoom';
import { inquirySuccess } from '~/ee/omnichannel/actions/inquiry';
import inquiry, { initialState } from '~/ee/omnichannel/reducers/inquiry';
import sdk from '~/lib/services/sdk';
import { store } from '~/lib/store/auxStore';
import subscribeInquiry from '../inquiry';

jest.mock('~/lib/services/sdk', () => ({
	onStreamData: jest.fn(),
	subscribe: jest.fn().mockResolvedValue({})
}));
jest.mock('~/lib/services/restApi', () => ({
	getAgentDepartments: jest.fn().mockResolvedValue({ success: true, departments: [] })
}));
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: jest.fn(), dispatch: jest.fn() }
}));

const queuedInquiry = (_id: string, message: string) => ({ _id, message, status: 'queued' }) as IOmnichannelRoom;

it('applies a burst in delivery order across the reconnect refresh without mutating earlier queue snapshots', async () => {
	let state = initialState;
	const actions: string[] = [];
	const listeners = new Map<string, (message: any) => void>();
	jest.mocked(sdk.onStreamData).mockImplementation((topic, callback) => {
		listeners.set(topic, callback);
		return Promise.resolve({ stop: () => listeners.delete(topic) });
	});
	jest.mocked(store.dispatch).mockImplementation(action => {
		actions.push(action.type);
		state = inquiry(state, action as Parameters<typeof inquiry>[1]);
		return action;
	});
	jest
		.mocked(store.getState)
		.mockImplementation(() => ({ login: { user: { id: 'agent' } }, inquiry: state }) as ReturnType<typeof store.getState>);

	const subscription = await subscribeInquiry();
	const receive = listeners.get('stream-livechat-inquiry-queue-observer')!;
	const reconnect = listeners.get('connected')!;
	const first = queuedInquiry('first', 'initial');
	const second = queuedInquiry('second', 'waiting');
	store.dispatch(inquirySuccess([first, second]));
	const initialQueue = state.queued;
	Object.freeze(initialQueue);

	receive({ fields: { args: [{ ...first, type: 'changed', message: 'updated before reconnect' }] } });
	expect(state.queued.map(({ message }) => message)).toEqual(['updated before reconnect', 'waiting']);
	receive({ fields: { args: [{ ...second, type: 'removed', status: 'taken' }] } });
	reconnect(undefined);
	expect(state.queued.map(({ _id }) => _id)).toEqual(['first']);
	expect(actions.at(-1)).toBe(INQUIRY.REQUEST);

	store.dispatch(inquirySuccess([second, first, first]));
	receive({ fields: { args: [{ ...first, type: 'changed', message: 'updated after reconnect' }] } });
	receive({ fields: { args: [{ ...queuedInquiry('ignored', 'ignored'), type: 'added' }] } });
	receive({ fields: { args: [{ ...queuedInquiry('third', 'new'), type: 'changed' }] } });
	expect(state.queued.map(({ _id, message }) => [_id, message])).toEqual([
		['second', 'waiting'],
		['first', 'updated after reconnect'],
		['first', 'updated after reconnect'],
		['third', 'new']
	]);
	expect(state.queued[0]).toBe(second);
	expect(initialQueue).toEqual([first, second]);
	expect(initialQueue[0].message).toBe('initial');
	subscription.stop();
});
