import EventEmitter from '~/lib/methods/helpers/events';
import { store } from '~/lib/store/auxStore';
import subscribeInquiry from '../inquiry';
import '../..';

const { SDKEventEmitter } = jest.requireActual('@rocket.chat/sdk/lib/emitter');
const mockStreams: { current: any } = { current: null };

jest.mock('~/lib/services/sdk', () => ({
	onStreamData: (event: string, callback: Function) => {
		mockStreams.current.on(event, callback);
		return Promise.resolve({ stop: () => mockStreams.current.off(event, callback) });
	},
	subscribe: jest.fn().mockResolvedValue({})
}));
jest.mock('~/lib/services/restApi', () => ({
	getAgentDepartments: jest.fn().mockResolvedValue({ success: true, departments: [] })
}));
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: jest.fn(), dispatch: jest.fn() }
}));

const streamTopic = 'stream-livechat-inquiry-queue-observer';

const listenerCounts = () => ({
	connected: mockStreams.current._listeners.connected?.length ?? 0,
	queue: mockStreams.current._listeners[streamTopic]?.length ?? 0
});

const flushPromises = () => new Promise(process.nextTick);

const login = (userId?: string) =>
	jest.mocked(store.getState).mockReturnValue({ login: { user: { id: userId } } } as ReturnType<typeof store.getState>);

beforeEach(() => {
	mockStreams.current = new SDKEventEmitter();
	jest.mocked(store.dispatch).mockClear();
	jest.spyOn(console, 'log').mockImplementation(() => {});
	login('agent');
});

it('keeps one queue listener and no connected listener when subscribing again', async () => {
	await subscribeInquiry();
	await subscribeInquiry();
	await flushPromises();

	expect(listenerCounts()).toEqual({ connected: 0, queue: 1 });
});

it('dispatches a queue event once after subscribing again', async () => {
	await subscribeInquiry();
	await subscribeInquiry();
	await flushPromises();

	mockStreams.current.emit(streamTopic, { fields: { args: [{ _id: 'inquiry', type: 'changed', status: 'queued' }] } });

	expect(store.dispatch).toHaveBeenCalledTimes(1);
});

it('does not pile up listeners when subscribing rejects after registering them', async () => {
	login(undefined);

	await expect(subscribeInquiry()).rejects.toBeUndefined();
	await expect(subscribeInquiry()).rejects.toBeUndefined();
	await flushPromises();

	expect(listenerCounts()).toEqual({ connected: 0, queue: 1 });
});

it('removes every listener on INQUIRY_UNSUBSCRIBE after repeated INQUIRY_SUBSCRIBE', async () => {
	EventEmitter.emit('INQUIRY_SUBSCRIBE');
	await flushPromises();
	EventEmitter.emit('INQUIRY_SUBSCRIBE');
	await flushPromises();

	EventEmitter.emit('INQUIRY_UNSUBSCRIBE');
	await flushPromises();

	expect(listenerCounts()).toEqual({ connected: 0, queue: 0 });
});
